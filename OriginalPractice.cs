using Microsoft.Data.Sqlite;
using System.Text.Json;

public sealed record PracticeQuestion(string Id, string Exam, string Title, int Number, int Subject,
    string Topic, string Stem, string[] Options, int Answer, string Explanation);

public static class OriginalPractice
{
    public static void InsertSeed(SqliteCommand command, string root)
    {
        var path = Path.Combine(root, "Database", "original-practice.json");
        var rows = JsonSerializer.Deserialize<PracticeQuestion[]>(File.ReadAllText(path), JsonSerializerOptions.Web)
            ?? throw new InvalidDataException("Original practice must be a JSON array.");
        command.Parameters.Clear();
        command.CommandText = "INSERT INTO original_question (id, exam, subject, number, content_json) VALUES ($id, $exam, $subject, $number, $json)";
        var id = command.Parameters.AddWithValue("$id", "");
        var exam = command.Parameters.AddWithValue("$exam", "");
        var subject = command.Parameters.AddWithValue("$subject", 0);
        var number = command.Parameters.AddWithValue("$number", 0);
        var json = command.Parameters.AddWithValue("$json", "");
        foreach (var row in rows)
        {
            if (row is null || row.Id is null || !row.Id.StartsWith("original:", StringComparison.Ordinal) ||
                row.Exam is null || !row.Exam.StartsWith("original-", StringComparison.Ordinal) ||
                row.Subject is < 0 or > 4 || row.Number is < 1 or > 100 || row.Subject != (row.Number - 1) / 20 ||
                string.IsNullOrWhiteSpace(row.Title) || string.IsNullOrWhiteSpace(row.Topic) ||
                string.IsNullOrWhiteSpace(row.Stem) || string.IsNullOrWhiteSpace(row.Explanation) ||
                row.Answer is < 1 or > 4 || row.Options is not { Length: 4 } ||
                row.Options.Any(string.IsNullOrWhiteSpace) || row.Options.Distinct().Count() != 4)
                throw new InvalidDataException("Each original question needs a round, subject, four distinct choices, one answer and an explanation.");
            id.Value = row.Id;
            exam.Value = row.Exam;
            subject.Value = row.Subject;
            number.Value = row.Number;
            json.Value = JsonSerializer.Serialize(row, JsonSerializerOptions.Web);
            command.ExecuteNonQuery();
        }
    }

    public static IReadOnlyList<PracticeQuestion> Read(SqliteConnection connection)
    {
        using var command = connection.CreateCommand();
        command.CommandText = "SELECT content_json FROM original_question ORDER BY exam DESC, number";
        using var reader = command.ExecuteReader();
        var rows = new List<PracticeQuestion>();
        while (reader.Read())
            rows.Add(JsonSerializer.Deserialize<PracticeQuestion>(reader.GetString(0), JsonSerializerOptions.Web)
                ?? throw new InvalidDataException("Invalid original practice question."));
        return rows.AsReadOnly();
    }
}
