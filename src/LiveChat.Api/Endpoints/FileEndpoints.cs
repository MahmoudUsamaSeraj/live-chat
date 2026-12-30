using LiveChat.Api.Contracts;
using LiveChat.Api.Data;
using LiveChat.Api.Files;
using LiveChat.Api.Models;
using LiveChat.Api.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace LiveChat.Api.Endpoints;

/// <summary>Upload and download, shared by the visitor and admin endpoints.</summary>
public static class FileEndpoints
{
    public static async Task<MessageDto> SendAsync(
        ChatService chat, IOptions<ChatOptions> options,
        int conversationId, MessageSender sender, IFormFile file, Guid clientMessageId, bool isVoice)
    {
        if (file.Length > options.Value.MaxFileSizeBytes)
        {
            throw new ChatException("fileTooLarge", $"Files can be up to {options.Value.MaxFileSizeMb} MB.");
        }

        var content = new byte[file.Length];
        await using var stream = file.OpenReadStream();
        await stream.ReadExactlyAsync(content);
        return await chat.SendFileAsync(
            conversationId, sender, clientMessageId, new IncomingFile(file.FileName, content, isVoice));
    }

    /// <param name="ownerConversationId">The only conversation whose files may be read, or null for the admin.</param>
    public static async Task<IResult> DownloadAsync(
        LiveChatDbContext db, FileStorage storage, HttpResponse response, int fileId, int? ownerConversationId)
    {
        var file = await db.Messages.AsNoTracking()
            .Where(m => m.File!.Id == fileId && (ownerConversationId == null || m.ConversationId == ownerConversationId))
            .Select(m => m.File)
            .SingleOrDefaultAsync();
        if (file is null || !File.Exists(storage.GetPath(file.StoredName)))
        {
            return Results.NotFound();
        }

        response.Headers.XContentTypeOptions = "nosniff";
        response.Headers.CacheControl = "private, no-store";
        return Results.File(storage.GetPath(file.StoredName), file.ContentType, file.OriginalName);
    }
}
