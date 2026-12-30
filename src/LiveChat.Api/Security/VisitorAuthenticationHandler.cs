using System.Security.Claims;
using System.Text.Encodings.Web;
using LiveChat.Api.Data;
using LiveChat.Api.Hubs;
using Microsoft.AspNetCore.Authentication;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace LiveChat.Api.Security;

/// <summary>Signs a visitor in to exactly one conversation, using the session token as a bearer token.</summary>
public class VisitorAuthenticationHandler(
    IOptionsMonitor<AuthenticationSchemeOptions> options,
    ILoggerFactory logger,
    UrlEncoder encoder,
    LiveChatDbContext db)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        if (ReadToken() is not { } token)
        {
            return AuthenticateResult.NoResult();
        }

        var hash = VisitorToken.Hash(token);
        var conversationId = await db.Conversations
            .Where(c => c.TokenHash == hash)
            .Select(c => (int?)c.Id)
            .SingleOrDefaultAsync();
        if (conversationId is null)
        {
            return AuthenticateResult.Fail("Unknown session token.");
        }

        var identity = new ClaimsIdentity(
            [new Claim(AuthSchemes.ConversationIdClaim, conversationId.Value.ToString())], Scheme.Name);
        return AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), Scheme.Name));
    }

    private string? ReadToken()
    {
        const string prefix = "Bearer ";
        var header = Request.Headers.Authorization.ToString();
        if (header.StartsWith(prefix, StringComparison.OrdinalIgnoreCase))
        {
            return header[prefix.Length..].Trim();
        }

        // Browsers cannot set headers on a WebSocket, so SignalR sends the token in the query string.
        var query = Request.Query["access_token"].ToString();
        return Request.Path.StartsWithSegments(VisitorHub.Path) && query.Length > 0 ? query : null;
    }
}
