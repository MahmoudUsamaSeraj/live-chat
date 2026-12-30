using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using LiveChat.Api.Contracts;
using LiveChat.Api.Data;
using LiveChat.Api.Hubs;
using LiveChat.Api.Services;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Time.Testing;

namespace LiveChat.Api.Tests.Support;

/// <summary>
/// Runs the whole API in memory with a temporary SQLite database and upload folder, and a clock that the test moves.
/// The background check for unanswered chats is off by default, so that each test decides when it runs.
/// </summary>
public class LiveChatFactory(bool runMonitor = false, string? folder = null) : WebApplicationFactory<Program>
{
    public const string AdminPassword = "test-password";

    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() },
    };

    public string Folder { get; } =
        folder ?? Directory.CreateTempSubdirectory("livechat-tests-").FullName;

    public FakeTimeProvider Clock { get; } = new(new DateTimeOffset(2026, 1, 1, 12, 0, 0, TimeSpan.Zero));

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.UseSetting("Admin:Password", AdminPassword);
        builder.UseSetting("Database:MigrateOnStartup", "false");
        builder.UseSetting("Chat:UploadsPath", Path.Combine(Folder, "uploads"));
        builder.ConfigureServices(services =>
        {
            var connection = $"Data Source={Path.Combine(Folder, "chat.db")};Pooling=False";
            services.RemoveAll<IDbContextOptionsConfiguration<LiveChatDbContext>>();
            services.AddDbContext<LiveChatDbContext>(options => options.UseSqlite(connection));
            using (var db = new LiveChatDbContext(
                new DbContextOptionsBuilder<LiveChatDbContext>().UseSqlite(connection).Options))
            {
                db.Database.EnsureCreated();
            }

            services.Replace(ServiceDescriptor.Singleton<TimeProvider>(Clock));
            if (!runMonitor)
            {
                services.Remove(services.Single(s => s.ImplementationType == typeof(NoResponseMonitor)));
            }
        });
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        if (disposing && folder is null && Directory.Exists(Folder))
        {
            Directory.Delete(Folder, recursive: true);
        }
    }

    public async Task<HttpClient> SignInAdminAsync()
    {
        var client = CreateClient();
        var response = await client.PostAsJsonAsync("/api/admin/login", new LoginRequest("admin", AdminPassword));
        response.EnsureSuccessStatusCode();
        return client;
    }

    public async Task<TestVisitor> StartChatAsync(string name = "Sara")
    {
        var client = CreateClient();
        var response = await client.PostAsJsonAsync("/api/visitor/chat", new StartChatRequest(name));
        response.EnsureSuccessStatusCode();
        var started = (await response.Content.ReadFromJsonAsync<StartChatResponse>(Json))!;
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", started.Token);
        var id = await InDbAsync(db => db.Conversations.MaxAsync(c => c.Id));
        return new TestVisitor(id, started.Token, client);
    }

    public HubConnection VisitorConnection(TestVisitor visitor) =>
        BuildConnection(VisitorHub.Path, options => options.AccessTokenProvider = () => Task.FromResult<string?>(visitor.Token));

    /// <summary>Signs in and carries the cookie over to the connection.</summary>
    public async Task<HubConnection> AdminConnectionAsync()
    {
        var response = await CreateClient().PostAsJsonAsync("/api/admin/login", new LoginRequest("admin", AdminPassword));
        var cookie = response.Headers.GetValues("Set-Cookie").Single().Split(';')[0];
        return BuildConnection(AdminHub.Path, options => options.Headers["Cookie"] = cookie);
    }

    private HubConnection BuildConnection(
        string path, Action<Microsoft.AspNetCore.Http.Connections.Client.HttpConnectionOptions> configure) =>
        new HubConnectionBuilder()
            .WithUrl(new Uri(Server.BaseAddress, path), options =>
            {
                options.HttpMessageHandlerFactory = _ => Server.CreateHandler();
                options.Transports = Microsoft.AspNetCore.Http.Connections.HttpTransportType.LongPolling;
                configure(options);
            })
            .AddJsonProtocol(options => options.PayloadSerializerOptions.Converters.Add(new JsonStringEnumConverter()))
            .Build();

    public async Task<T> InChatAsync<T>(Func<ChatService, Task<T>> action)
    {
        await using var scope = Services.CreateAsyncScope();
        return await action(scope.ServiceProvider.GetRequiredService<ChatService>());
    }

    public Task InChatAsync(Func<ChatService, Task> action) =>
        InChatAsync(async chat =>
        {
            await action(chat);
            return true;
        });

    public async Task<T> InDbAsync<T>(Func<LiveChatDbContext, Task<T>> query)
    {
        await using var scope = Services.CreateAsyncScope();
        return await query(scope.ServiceProvider.GetRequiredService<LiveChatDbContext>());
    }
}

public record TestVisitor(int ConversationId, string Token, HttpClient Client);
