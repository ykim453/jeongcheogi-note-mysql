using Microsoft.Data.Sqlite;
using System.Text.Json;

public sealed class ExamCatalog
{
    private const string DatabaseName = "exam-catalog.sqlite3";
    private readonly IReadOnlyDictionary<(int ExamRef, int Number), CbtQuestion> _questions;
    public IReadOnlyList<ExamRound> Rounds { get; }
    public IReadOnlyList<PracticeQuestion> PracticeQuestions { get; }
    public bool PackagedDatabase { get; }
    public int QuestionCount => _questions.Count;

    public CbtQuestion? FindQuestion(int examRef, int number) => _questions.GetValueOrDefault((examRef, number));

    public ExamCatalog(string root)
    {
        var database = Path.Combine(root, "Database", DatabaseName);
        PackagedDatabase = File.Exists(database);
        using var connection = Open(PackagedDatabase ? database : ":memory:",
            PackagedDatabase ? SqliteOpenMode.ReadOnly : SqliteOpenMode.Memory);
        if (!PackagedDatabase)
            ApplySeed(connection, root);

        using var query = connection.CreateCommand();
        query.CommandText = "SELECT year, round, title, exam_date, cbt_ref FROM exam_round ORDER BY year DESC, round DESC";
        using var reader = query.ExecuteReader();
        var rounds = new List<ExamRound>();
        while (reader.Read())
        {
            var year = reader.GetInt32(0);
            var round = reader.GetInt32(1);
            var kokRound = FormattableString.Invariant($"{year}-{round}");
            var id = FormattableString.Invariant($"{year}-{(year == 2020 && round == 1 ? 12 : round):00}");
            int? cbtRef = reader.IsDBNull(4) ? null : reader.GetInt32(4);
            var kind = year > 2022 || (year == 2022 && round == 3) ? "reconstructed" : "past";
            rounds.Add(new ExamRound(id, year, kokRound, reader.GetString(2), reader.GetString(3), cbtRef, kind,
                $"https://gichulkok.com/jeongbo-cheori-gisa/{kokRound}",
                cbtRef is int reference ? FormattableString.Invariant($"https://www.comcbt.com/cbt/page/{reference}/") : null));
        }

        if (rounds.Count == 0)
            throw new InvalidOperationException("The exam catalog is empty.");

        Rounds = rounds.AsReadOnly();
        reader.Close();
        _questions = ReadQuestions(connection);
        PracticeQuestions = OriginalPractice.Read(connection);
    }

    public static void CreatePackagedDatabase(string root)
    {
        var database = Path.Combine(root, "Database", DatabaseName);
        var buildFile = database + ".building";
        File.Delete(buildFile);
        try
        {
            using (var connection = Open(buildFile, SqliteOpenMode.ReadWriteCreate))
                ApplySeed(connection, root);
            File.Move(buildFile, database, overwrite: true);
        }
        finally
        {
            File.Delete(buildFile);
        }
    }

    private static SqliteConnection Open(string source, SqliteOpenMode mode)
    {
        var connection = new SqliteConnection(new SqliteConnectionStringBuilder
        {
            DataSource = source,
            Mode = mode,
            Pooling = false,
            ForeignKeys = true
        }.ToString());
        try
        {
            connection.Open();
            return connection;
        }
        catch
        {
            connection.Dispose();
            throw;
        }
    }

    private static void ApplySeed(SqliteConnection connection, string root, IReadOnlyList<CbtQuestion>? rows = null)
    {
        using var transaction = connection.BeginTransaction();
        using var command = connection.CreateCommand();
        command.Transaction = transaction;
        command.CommandText = File.ReadAllText(Path.Combine(root, "Database", "exam-catalog.sql"));
        command.ExecuteNonQuery();
        InsertQuestions(command, rows ?? ReadQuestionSeed(root));
        OriginalPractice.InsertSeed(command, root);
        transaction.Commit();
    }

    internal static CbtQuestion[] ReadQuestionSeed(string root)
    {
        var path = Path.Combine(root, "Database", "cbt-question-seed.json");
        return JsonSerializer.Deserialize<CbtQuestion[]>(File.ReadAllText(path), JsonSerializerOptions.Web)
            ?? throw new InvalidDataException("The CBT seed must be a JSON array.");
    }

    internal static void ValidateQuestionSeed(string root, IReadOnlyList<CbtQuestion> rows)
    {
        using var connection = Open(":memory:", SqliteOpenMode.Memory);
        ApplySeed(connection, root, rows);
    }

    private static void InsertQuestions(SqliteCommand command, IReadOnlyList<CbtQuestion> rows)
    {
        command.CommandText = """
            INSERT INTO cbt_question (exam_ref, number, stem, choice1, choice2, choice3, choice4, answer, source_title, source_url, license_url)
            VALUES ($ref, $number, $stem, $c1, $c2, $c3, $c4, $answer, $title, $source, $license)
            """;
        var names = new[] { "$ref", "$number", "$stem", "$c1", "$c2", "$c3", "$c4", "$answer", "$title", "$source", "$license" };
        var parameters = names.Select(name => command.Parameters.AddWithValue(name, DBNull.Value)).ToArray();
        foreach (var row in rows)
        {
            ValidateQuestion(row);
            object[] values = [row.ExamRef, row.Number, row.Stem, row.Options[0], row.Options[1], row.Options[2],
                row.Options[3], row.Answer, row.SourceTitle, row.SourceUrl, row.LicenseUrl];
            for (var i = 0; i < parameters.Length; i++) parameters[i].Value = values[i];
            command.ExecuteNonQuery();
        }
    }

    internal static void ValidateQuestion(CbtQuestion? row)
    {
        if (row is null || row.ExamRef < 1 || row.Number is < 1 or > 100 || row.Answer is < 1 or > 4 ||
            !ValidText(row.Stem, 8000) || row.Options is not { Length: 4 } || row.Options.Any(option => !ValidText(option, 6000)) ||
            !ValidText(row.SourceTitle, 250) || !PublicHttpsUrl(row.SourceUrl) || !PublicHttpsUrl(row.LicenseUrl))
            throw new InvalidDataException("Each CBT row needs four choices, an answer, a source and a license reference.");
    }

    private static bool ValidText(string? value, int limit) => !string.IsNullOrWhiteSpace(value) && value.Length <= limit;

    internal static bool PublicHttpsUrl(string? value) => ValidText(value, 2000) &&
        Uri.TryCreate(value, UriKind.Absolute, out var uri) && uri.Scheme == Uri.UriSchemeHttps &&
        uri.HostNameType == UriHostNameType.Dns && !uri.IsLoopback && uri.IsDefaultPort && uri.UserInfo.Length == 0;

    private static IReadOnlyDictionary<(int, int), CbtQuestion> ReadQuestions(SqliteConnection connection)
    {
        using var command = connection.CreateCommand();
        command.CommandText = """
            SELECT exam_ref, number, stem, choice1, choice2, choice3, choice4, answer, source_title, source_url, license_url
            FROM cbt_question
            """;
        using var reader = command.ExecuteReader();
        var result = new Dictionary<(int, int), CbtQuestion>();
        while (reader.Read())
        {
            var question = new CbtQuestion(reader.GetInt32(0), reader.GetInt32(1), reader.GetString(2),
                [reader.GetString(3), reader.GetString(4), reader.GetString(5), reader.GetString(6)], reader.GetInt32(7),
                reader.GetString(8), reader.GetString(9), reader.GetString(10));
            result.Add((question.ExamRef, question.Number), question);
        }
        return result;
    }
}

public sealed record ExamRound(string Id, int Year, string KokRound, string Title, string Date, int? Ref, string Kind,
    string Url, string? CbtUrl);

public sealed record CbtQuestion(int ExamRef, int Number, string Stem, string[] Options, int Answer,
    string SourceTitle, string SourceUrl, string LicenseUrl);
