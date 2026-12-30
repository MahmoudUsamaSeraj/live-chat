using LiveChat.Api.Contracts;
using LiveChat.Api.Models;
using LiveChat.Api.Security;
using LiveChat.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;

namespace LiveChat.Api.Hubs;

/// <summary>Real-time connection of the dashboard. One connection serves all conversations.</summary>
[Authorize(AuthenticationSchemes = AuthSchemes.Admin)]
public class AdminHub(ChatService chat) : Hub<IAdminClient>
{
    public const string Path = "/hubs/admin";

    public Task<SendResult> SendText(int conversationId, Guid clientMessageId, string text) =>
        SendResults.From(() => chat.SendTextAsync(conversationId, MessageSender.Admin, clientMessageId, text));

    public Task MarkSeen(int conversationId, int lastMessageId) =>
        chat.MarkSeenAsync(conversationId, MessageSender.Admin, lastMessageId);
}
