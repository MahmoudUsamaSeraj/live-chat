using LiveChat.Api.Contracts;
using LiveChat.Api.Models;

namespace LiveChat.Api.Hubs;

/// <summary>Events pushed to both sides.</summary>
public interface IChatClient
{
    Task MessageReceived(MessageDto message);
    Task MessagesSeen(MessagesSeenDto seen);
}

public interface IVisitorClient : IChatClient
{
    Task ChatClosed(CloseReason reason);
    Task LimitsChanged(VisitorLimitsDto limits);
}

public interface IAdminClient : IChatClient
{
    Task ConversationChanged(ConversationSummaryDto conversation);
    Task SettingsChanged(SettingsDto settings);
}
