using System.Security.Claims;

namespace LiveChat.Api.Security;

public static class AuthSchemes
{
    public const string Admin = "Admin";
    public const string Visitor = "Visitor";

    public const string ConversationIdClaim = "conversation_id";

    public static int GetConversationId(this ClaimsPrincipal visitor) =>
        int.Parse(visitor.FindFirstValue(ConversationIdClaim)
            ?? throw new InvalidOperationException("The user is not a visitor."));
}
