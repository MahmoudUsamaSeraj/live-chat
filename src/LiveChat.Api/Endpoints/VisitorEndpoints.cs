using System.Security.Claims;
using LiveChat.Api.Contracts;
using LiveChat.Api.Data;
using LiveChat.Api.Files;
using LiveChat.Api.Models;
using LiveChat.Api.Security;
using LiveChat.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace LiveChat.Api.Endpoints;

public static class VisitorEndpoints
{
    public static void MapVisitorEndpoints(this IEndpointRouteBuilder app)
    {
        var visitor = app.MapGroup("/api/visitor")
            .RequireAuthorization(new AuthorizeAttribute { AuthenticationSchemes = AuthSchemes.Visitor });

        visitor.MapPost("/chat", async (StartChatRequest request, ChatService chat, SettingsService settings) =>
        {
            var (token, conversation) = await chat.StartAsync(request.Name);
            return new StartChatResponse(token, new VisitorChatDto(
                conversation.VisitorName, conversation.Status, conversation.CloseReason,
                await settings.GetVisitorLimitsAsync(), []));
        }).AllowAnonymous();

        visitor.MapGet("/chat", async (
            ClaimsPrincipal user, LiveChatDbContext db, ConversationQueries conversations, SettingsService settings) =>
        {
            var id = user.GetConversationId();
            var conversation = await db.Conversations.AsNoTracking().SingleAsync(c => c.Id == id);
            return new VisitorChatDto(
                conversation.VisitorName, conversation.Status, conversation.CloseReason,
                await settings.GetVisitorLimitsAsync(), await conversations.GetMessagesAsync(id));
        });

        visitor.MapPost("/files", (
            ClaimsPrincipal user, ChatService chat, IOptions<ChatOptions> options,
            IFormFile file, [FromForm] Guid clientMessageId, [FromForm] bool isVoice) =>
                FileEndpoints.SendAsync(chat, options, user.GetConversationId(), MessageSender.Visitor,
                    file, clientMessageId, isVoice))
            .DisableAntiforgery(); // Signed in by a header that other sites cannot send.

        visitor.MapGet("/files/{id:int}", (
            int id, ClaimsPrincipal user, LiveChatDbContext db, FileStorage storage, HttpResponse response) =>
                FileEndpoints.DownloadAsync(db, storage, response, id, user.GetConversationId()));
    }
}
