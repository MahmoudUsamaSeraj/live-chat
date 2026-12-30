using System.Text.Json.Serialization;
using System.Threading.RateLimiting;
using LiveChat.Api.Contracts;
using LiveChat.Api.Data;
using LiveChat.Api.Endpoints;
using LiveChat.Api.Files;
using LiveChat.Api.Hubs;
using LiveChat.Api.Models;
using LiveChat.Api.Security;
using LiveChat.Api.Services;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);
var services = builder.Services;

services.AddOptions<ChatOptions>().BindConfiguration("Chat").ValidateDataAnnotations().ValidateOnStart();
services.AddDbContext<LiveChatDbContext>(options =>
    options.UseSqlServer(builder.Configuration.GetConnectionString("Default")));

services.AddSingleton(TimeProvider.System);
services.AddSingleton<ConversationLocks>();
services.AddSingleton<PresenceTracker>();
services.AddSingleton<FileStorage>();
services.AddSingleton<ChatNotifier>();
services.AddSingleton<IPasswordHasher<AdminUser>, PasswordHasher<AdminUser>>();
services.AddScoped<ChatService>();
services.AddScoped<ConversationQueries>();
services.AddScoped<SettingsService>();
services.AddScoped<DbSeeder>();
services.AddHostedService<NoResponseMonitor>();

services.AddAuthentication()
    .AddScheme<AuthenticationSchemeOptions, VisitorAuthenticationHandler>(AuthSchemes.Visitor, null)
    .AddCookie(AuthSchemes.Admin, options =>
    {
        options.Cookie.Name = "LiveChat.Admin";
        options.Cookie.HttpOnly = true;
        options.Cookie.SameSite = SameSiteMode.Strict;
        options.ExpireTimeSpan = TimeSpan.FromHours(12);

        // This is an API: answer with a status code instead of redirecting to a login page.
        options.Events.OnRedirectToLogin = context =>
        {
            context.Response.StatusCode = StatusCodes.Status401Unauthorized;
            return Task.CompletedTask;
        };
    });
services.AddAuthorization();

services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.OnRejected = async (context, cancellation) => await context.HttpContext.Response.WriteAsJsonAsync(
        new ErrorDto("tooManyAttempts", "Too many attempts. Wait a minute and try again."), cancellation);
    options.AddPolicy(AdminEndpoints.LoginRateLimit, context => RateLimitPartition.GetFixedWindowLimiter(
        context.Connection.RemoteIpAddress, _ => new() { PermitLimit = 10, Window = TimeSpan.FromMinutes(1) }));
});

services.ConfigureHttpJsonOptions(options =>
    options.SerializerOptions.Converters.Add(new JsonStringEnumConverter()));
services.AddSignalR(options => options.MaximumReceiveMessageSize = 256 * 1024)
    .AddJsonProtocol(options => options.PayloadSerializerOptions.Converters.Add(new JsonStringEnumConverter()));

var app = builder.Build();

app.UseExceptionHandler(new ExceptionHandlerOptions
{
    AllowStatusCode404Response = true,
    SuppressDiagnosticsCallback = context => context.Exception is ChatException, // Expected; not worth an error log.
    ExceptionHandler = async context =>
    {
        var error = context.Features.Get<IExceptionHandlerFeature>()?.Error is ChatException chatException
            ? chatException.ToDto()
            : new ErrorDto("serverError", "Something went wrong. Please try again.");
        context.Response.StatusCode = error.Code switch
        {
            "serverError" => StatusCodes.Status500InternalServerError,
            "notFound" => StatusCodes.Status404NotFound,
            "chatClosed" => StatusCodes.Status409Conflict,
            _ => StatusCodes.Status400BadRequest,
        };
        await context.Response.WriteAsJsonAsync(error);
    },
});

app.UseDefaultFiles();
app.UseStaticFiles();
app.UseAuthentication();
app.UseAuthorization();
app.UseRateLimiter();

app.MapVisitorEndpoints();
app.MapAdminEndpoints();
app.MapHub<VisitorHub>(VisitorHub.Path);
app.MapHub<AdminHub>(AdminHub.Path);

// After "npm run build" the API also serves the frontend, whose routes are resolved in the browser.
app.Map("/api/{**path}", () => Results.NotFound());
app.MapFallbackToFile("index.html");

await using (var scope = app.Services.CreateAsyncScope())
{
    var db = scope.ServiceProvider.GetRequiredService<LiveChatDbContext>();
    if (app.Configuration.GetValue("Database:MigrateOnStartup", true))
    {
        await db.Database.MigrateAsync();
    }

    await scope.ServiceProvider.GetRequiredService<DbSeeder>().SeedAsync();
}

app.Run();
