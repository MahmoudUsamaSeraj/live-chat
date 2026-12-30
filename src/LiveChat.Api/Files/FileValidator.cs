using System.IO.Compression;
using System.Text;
using LiveChat.Api.Models;
using LiveChat.Api.Services;

namespace LiveChat.Api.Files;

public record AcceptedFile(string Name, MessageKind Kind, string ContentType, TimeSpan? Duration);

/// <summary>Decides whether an upload is allowed, looking at its actual content as well as its extension.</summary>
public static class FileValidator
{
    /// <summary>Encoders round recordings differently, so allow a little more than the exact limit.</summary>
    public static readonly TimeSpan VoiceTolerance = TimeSpan.FromSeconds(2);

    private const int MaxNameLength = 255;

    private record FileType(MessageKind Kind, string ContentType, Func<byte[], bool> Matches);

    private static readonly Dictionary<string, FileType> Attachments = new(StringComparer.OrdinalIgnoreCase)
    {
        [".jpg"] = new(MessageKind.Image, "image/jpeg", IsJpeg),
        [".jpeg"] = new(MessageKind.Image, "image/jpeg", IsJpeg),
        [".png"] = new(MessageKind.Image, "image/png",
            c => StartsWith(c, [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])),
        [".gif"] = new(MessageKind.Image, "image/gif", c => StartsWith(c, "GIF87a"u8) || StartsWith(c, "GIF89a"u8)),
        [".webp"] = new(MessageKind.Image, "image/webp",
            c => StartsWith(c, "RIFF"u8) && c.Length > 12 && c.AsSpan(8, 4).SequenceEqual("WEBP"u8)),
        [".pdf"] = new(MessageKind.Document, "application/pdf", c => StartsWith(c, "%PDF-"u8)),
        [".doc"] = new(MessageKind.Document, "application/msword", c => IsOldOffice(c, "WordDocument")),
        [".xls"] = new(MessageKind.Document, "application/vnd.ms-excel",
            c => IsOldOffice(c, "Workbook") || IsOldOffice(c, "Book")),
        [".docx"] = new(MessageKind.Document,
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            c => IsZipContaining(c, "word/document.xml")),
        [".xlsx"] = new(MessageKind.Document,
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            c => IsZipContaining(c, "xl/workbook.xml")),
        [".txt"] = new(MessageKind.Document, "text/plain", IsText),
    };

    private static readonly Dictionary<string, FileType> Recordings = new(StringComparer.OrdinalIgnoreCase)
    {
        [".webm"] = new(MessageKind.Voice, "audio/webm", c => StartsWith(c, [0x1A, 0x45, 0xDF, 0xA3])),
        [".ogg"] = new(MessageKind.Voice, "audio/ogg", c => StartsWith(c, "OggS"u8)),
        [".mp4"] = new(MessageKind.Voice, "audio/mp4",
            c => c.Length > 8 && c.AsSpan(4, 4).SequenceEqual("ftyp"u8)),
    };

    /// <param name="maxVoiceLength">Null when recordings may have any length.</param>
    public static AcceptedFile Validate(IncomingFile file, long maxSize, TimeSpan? maxVoiceLength)
    {
        if (file.Content.Length == 0)
        {
            throw new ChatException("emptyFile", "This file is empty.");
        }

        if (file.Content.Length > maxSize)
        {
            throw new ChatException("fileTooLarge", $"Files can be up to {maxSize / (1024 * 1024)} MB.");
        }

        // Some browsers send a full path. Keep only the last part, whatever the separator.
        var name = file.Name[(file.Name.LastIndexOfAny(['/', '\\']) + 1)..];
        var allowed = file.IsVoice ? Recordings : Attachments;
        if (!allowed.TryGetValue(Path.GetExtension(name), out var type))
        {
            throw new ChatException("fileTypeNotAllowed",
                "This file type is not allowed. Send an image (jpg, png, gif, webp) or a document "
                + "(pdf, doc, docx, xls, xlsx, txt).");
        }

        if (!type.Matches(file.Content))
        {
            throw new ChatException("fileContentMismatch", "The content of this file does not match its type.");
        }

        if (name.Length > MaxNameLength)
        {
            name = name[..(MaxNameLength - Path.GetExtension(name).Length)] + Path.GetExtension(name);
        }

        return new AcceptedFile(name, type.Kind, type.ContentType, file.IsVoice
            ? CheckDuration(file.Content, maxVoiceLength)
            : null);
    }

    private static TimeSpan CheckDuration(byte[] content, TimeSpan? limit)
    {
        var duration = AudioDuration.Read(content)
            ?? throw new ChatException("invalidRecording", "This recording could not be read.");
        if (limit is not null && duration > limit + VoiceTolerance)
        {
            throw new ChatException("recordingTooLong",
                $"Recordings can be up to {limit.Value.TotalMinutes:0.##} minutes long.");
        }

        return duration;
    }

    private static bool StartsWith(byte[] content, ReadOnlySpan<byte> signature) =>
        content.AsSpan().StartsWith(signature);

    private static bool IsJpeg(byte[] content) => StartsWith(content, [0xFF, 0xD8, 0xFF]);

    /// <summary>Old Office files are compound files that name their main stream in UTF-16.</summary>
    private static bool IsOldOffice(byte[] content, string streamName) =>
        StartsWith(content, [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1])
        && content.AsSpan().IndexOf(Encoding.Unicode.GetBytes(streamName + '\0')) >= 0;

    private static bool IsZipContaining(byte[] content, string entry)
    {
        if (!StartsWith(content, "PK"u8))
        {
            return false;
        }

        try
        {
            using var zip = new ZipArchive(new MemoryStream(content));
            return zip.GetEntry(entry) is not null;
        }
        catch (InvalidDataException)
        {
            return false;
        }
    }

    /// <summary>Accepts any text encoding, and rejects the control characters found in binary files.</summary>
    private static bool IsText(byte[] content)
    {
        if (StartsWith(content, [0xFF, 0xFE]) || StartsWith(content, [0xFE, 0xFF]))
        {
            return content.Length % 2 == 0;
        }

        return content.All(b => b >= 0x20 || b is (byte)'\t' or (byte)'\n' or (byte)'\r' or (byte)'\f');
    }
}
