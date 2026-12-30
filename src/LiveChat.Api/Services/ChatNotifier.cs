using LiveChat.Api.Contracts;
using LiveChat.Api.Hubs;
using LiveChat.Api.Models;
using Microsoft.AspNetCore.SignalR;

namespace LiveChat.Api.Services;

/// <summary>Pushes changes to the visitor of a conversation and to every signed-in admin.</summary>
public class ChatNotifier(IHubContext<VisitorHub, IVisitorClient> visitors, IHubContext<AdminHub, IAdminClient> admins)
{
    public async Task MessageSentAsync(MessageDto message)
    {
        await visitors.Clients.Group(VisitorHub.GroupName(message.ConversationId)).MessageReceived(message);
        await admins.Clients.All.MessageReceived(message);
    }

    public async Task MessagesSeenAsync(MessagesSeenDto seen)
    {
        await visitors.Clients.Group(VisitorHub.GroupName(seen.ConversationId)).MessagesSeen(seen);
        await admins.Clients.All.MessagesSeen(seen);
    }

    public Task ChatClosedAsync(int conversationId, CloseReason reason) =>
        visitors.Clients.Group(VisitorHub.GroupName(conversationId)).ChatClosed(reason);

    public Task ConversationChangedAsync(ConversationSummaryDto conversation) =>
        admins.Clients.All.ConversationChanged(conversation);

    public async Task SettingsChangedAsync(SettingsDto settings, VisitorLimitsDto limits)
    {
        await visitors.Clients.All.LimitsChanged(limits);
        await admins.Clients.All.SettingsChanged(settings);
    }
}
