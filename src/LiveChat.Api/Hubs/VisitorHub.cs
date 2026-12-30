using LiveChat.Api.Contracts;
using LiveChat.Api.Models;
using LiveChat.Api.Security;
using LiveChat.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;

namespace LiveChat.Api.Hubs;

/// <summary>Real-time connection of the user page. A visitor can only ever reach their own conversation.</summary>
[Authorize(AuthenticationSchemes = AuthSchemes.Visitor)]
public class VisitorHub(ChatService chat, PresenceTracker presence) : Hub<IVisitorClient>
{
    public const string Path = "/hubs/visitor";

    private int ConversationId => Context.User!.GetConversationId();

    public static string GroupName(int conversationId) => $"conversation-{conversationId}";

    public override async Task OnConnectedAsync()
    {
        await Groups.AddToGroupAsync(Context.ConnectionId, GroupName(ConversationId));
        if (presence.Connect(ConversationId, Context.ConnectionId))
        {
            await chat.NotifyConversationChangedAsync(ConversationId);
        }
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        if (presence.Disconnect(ConversationId, Context.ConnectionId))
        {
            await chat.NotifyConversationChangedAsync(ConversationId);
        }
    }

    public Task<SendResult> SendText(Guid clientMessageId, string text) =>
        SendResults.From(() => chat.SendTextAsync(ConversationId, MessageSender.Visitor, clientMessageId, text));

    public Task MarkSeen(int lastMessageId) =>
        chat.MarkSeenAsync(ConversationId, MessageSender.Visitor, lastMessageId);

    public Task ResponseInProgress() => chat.ExtendDeadlineAsync(ConversationId);
}
