namespace LiveChat.Api.Services;

/// <summary>Knows which visitors are connected. A visitor can have the chat open in several tabs.</summary>
public class PresenceTracker
{
    private readonly Dictionary<int, HashSet<string>> _connections = [];

    /// <returns>True when the visitor was offline before.</returns>
    public bool Connect(int conversationId, string connectionId)
    {
        lock (_connections)
        {
            if (!_connections.TryGetValue(conversationId, out var ids))
            {
                _connections[conversationId] = ids = [];
            }

            ids.Add(connectionId);
            return ids.Count == 1;
        }
    }

    /// <returns>True when this was the visitor's last connection.</returns>
    public bool Disconnect(int conversationId, string connectionId)
    {
        lock (_connections)
        {
            if (!_connections.TryGetValue(conversationId, out var ids) || !ids.Remove(connectionId) || ids.Count > 0)
            {
                return false;
            }

            _connections.Remove(conversationId);
            return true;
        }
    }

    public bool IsOnline(int conversationId)
    {
        lock (_connections)
        {
            return _connections.ContainsKey(conversationId);
        }
    }
}
