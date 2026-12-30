using System.Buffers.Text;
using System.Security.Cryptography;
using System.Text;

namespace LiveChat.Api.Security;

/// <summary>The secret that proves a browser owns a conversation.</summary>
public static class VisitorToken
{
    public static string Create() => Base64Url.EncodeToString(RandomNumberGenerator.GetBytes(32));

    public static string Hash(string token) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));
}
