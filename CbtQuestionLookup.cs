using AngleSharp.Dom;
using Microsoft.Extensions.Caching.Memory;
using System.Text.Json;

public sealed class CbtQuestionLookup : IDisposable
{
    private readonly ExamCatalog _catalog;
    private readonly IReadOnlyDictionary<(int ExamRef, int Number), CbtCatalogCrawler.CrawlTarget> _pages;
    private readonly IHttpClientFactory _clients;
    private readonly IMemoryCache _cache;
    private readonly ILogger<CbtQuestionLookup> _logger;
    private readonly SemaphoreSlim _fetchGate = new(1);
    private DateTimeOffset _nextFetch = DateTimeOffset.MinValue;

    public int ConfiguredQuestionCount => _pages.Count;

    public CbtQuestionLookup(ExamCatalog catalog, string? sourceManifestJson, IHttpClientFactory clients,
        IMemoryCache cache, ILogger<CbtQuestionLookup> logger)
    {
        _catalog = catalog;
        _clients = clients;
        _cache = cache;
        _logger = logger;
        try
        {
            _pages = CbtCatalogCrawler.PlanPages(string.IsNullOrWhiteSpace(sourceManifestJson) ? """{"sources":[]}""" : sourceManifestJson, catalog);
        }
        catch (Exception error) when (error is InvalidDataException or JsonException)
        {
            logger.LogWarning("CBT live sources disabled because the configured manifest is invalid ({Kind}).", error.GetType().Name);
            _pages = new Dictionary<(int, int), CbtCatalogCrawler.CrawlTarget>();
        }
    }

    public async Task<CbtLookupResult> LookupAsync(int examRef, int number, CancellationToken cancellationToken = default)
    {
        if (_catalog.FindQuestion(examRef, number) is { } saved)
            return new(saved);
        if (!_pages.TryGetValue((examRef, number), out var target))
            return new(null);

        var key = (CbtCatalogCrawler.HttpClientName, examRef, number);
        if (_cache.TryGetValue(key, out CbtLookupResult cached))
            return cached;
        if (!await _fetchGate.WaitAsync(0, cancellationToken))
            return new(null, Unavailable: true);

        try
        {
            if (_cache.TryGetValue(key, out cached))
                return cached;
            var delay = _nextFetch - DateTimeOffset.UtcNow;
            if (delay > TimeSpan.Zero)
                await Task.Delay(delay, cancellationToken);
            _nextFetch = DateTimeOffset.UtcNow.AddSeconds(1);
            using var client = _clients.CreateClient(CbtCatalogCrawler.HttpClientName);
            var question = await CbtCatalogCrawler.FetchQuestionAsync(client, target, cancellationToken);
            return _cache.Set(key, new CbtLookupResult(question), TimeSpan.FromMinutes(15));
        }
        catch (Exception error) when (!cancellationToken.IsCancellationRequested &&
            error is HttpRequestException or InvalidDataException or IOException or InvalidOperationException or
                DomException or OperationCanceledException)
        {
            _logger.LogWarning("CBT source failed for {ExamRef}/{Number} ({Kind}).", examRef, number, error.GetType().Name);
            return _cache.Set(key, new CbtLookupResult(null, Unavailable: true), TimeSpan.FromSeconds(20));
        }
        finally
        {
            _fetchGate.Release();
        }
    }

    public void Dispose() => _fetchGate.Dispose();
}

public readonly record struct CbtLookupResult(CbtQuestion? Question, bool Unavailable = false);
