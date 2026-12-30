using System.Security.Claims;
using LiveChat.Api.Contracts;
using LiveChat.Api.Data;
using LiveChat.Api.Files;
using LiveChat.Api.Models;
using LiveChat.Api.Security;
using LiveChat.Api.Services;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace LiveChat.Api.Endpoints;

public static class AdminEndpoints
{
    public const string LoginRateLimit = "login";

    public static void MapAdminEndpoints(this IEndpointRouteBuilder app)
    {
        var admin = app.MapGroup("/api/admin")
            .RequireAuthorization(new AuthorizeAttribute { AuthenticationSchemes = AuthSchemes.Admin });

        admin.MapPost("/login", LoginAsync).AllowAnonymous().RequireRateLimiting(LoginRateLimit);

        admin.MapPost("/logout", (HttpContext context) => context.SignOutAsync(AuthSchemes.Admin));

        admin.MapGet("/me", (ClaimsPrincipal user, IOptions<ChatOptions> options) =>
            new AdminDto(user.Identity!.Name!, options.Value.MaxFileSizeMb));

        admin.MapGet("/conversations", (ConversationQueries conversations) => conversations.ListAsync());

        admin.MapGet("/conversations/{id:int}/messages", (int id, ConversationQueries conversations) =>
            conversations.GetMessagesAsync(id));

        admin.MapPost("/conversations/{id:int}/close", (int id, ChatService chat) => chat.CloseByAdminAsync(id));

        admin.MapPost("/conversations/{id:int}/files", (
            int id, ChatService chat, IOptions<ChatOptions> options,
            IFormFile file, [FromForm] Guid clientMessageId, [FromForm] bool isVoice) =>
                FileEndpoints.SendAsync(chat, options, id, MessageSender.Admin, file, clientMessageId, isVoice))
            .DisableAntiforgery(); // The sign-in cookie is SameSite=Strict, so other sites cannot send it.

        admin.MapGet("/files/{id:int}", (
            int id, LiveChatDbContext db, FileStorage storage, HttpResponse response) =>
                FileEndpoints.DownloadAsync(db, storage, response, id, ownerConversationId: null));

        admin.MapGet("/settings", async (SettingsService settings) =>
        {
            var current = await settings.GetAsync();
            return new SettingsDto(current.MaxMessageCharacters, current.MaxVoiceMinutes);
        });

        admin.MapPut("/settings", (SettingsDto update, SettingsService settings) => settings.UpdateAsync(update));
    }

    private static async Task<IResult> LoginAsync(
        LoginRequest request, HttpContext context, LiveChatDbContext db, IPasswordHasher<AdminUser> hasher)
    {
        var admin = await db.Admins.SingleOrDefaultAsync(a => a.Username == request.Username);
        if (admin is null || hasher.VerifyHashedPassword(admin, admin.PasswordHash, request.Password ?? "")
            == PasswordVerificationResult.Failed)
        {
            return Results.Json(new ErrorDto("invalidLogin", "Wrong username or password."),
                statusCode: StatusCodes.Status401Unauthorized);
        }

        var identity = new ClaimsIdentity([new Claim(ClaimTypes.Name, admin.Username)], AuthSchemes.Admin);
        await context.SignInAsync(AuthSchemes.Admin, new ClaimsPrincipal(identity));
        return Results.NoContent();
    }
}
