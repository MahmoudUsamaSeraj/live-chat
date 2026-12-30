using System.Text;
using LiveChat.Api.Files;
using LiveChat.Api.Models;
using LiveChat.Api.Services;
using LiveChat.Api.Tests.Support;

namespace LiveChat.Api.Tests;

public class FileValidatorTests
{
    private const long MaxSize = 1024 * 1024;

    public static TheoryData<string, byte[], MessageKind> AllowedFiles => new()
    {
        { "photo.jpg", TestFiles.Jpeg, MessageKind.Image },
        { "photo.JPEG", TestFiles.Jpeg, MessageKind.Image },
        { "photo.png", TestFiles.Png, MessageKind.Image },
        { "photo.gif", TestFiles.Gif, MessageKind.Image },
        { "photo.webp", TestFiles.Webp, MessageKind.Image },
        { "file.pdf", TestFiles.Pdf, MessageKind.Document },
        { "file.doc", TestFiles.OldOffice("WordDocument"), MessageKind.Document },
        { "file.xls", TestFiles.OldOffice("Workbook"), MessageKind.Document },
        { "file.docx", TestFiles.Zip("word/document.xml"), MessageKind.Document },
        { "file.xlsx", TestFiles.Zip("xl/workbook.xml"), MessageKind.Document },
        { "ملاحظات.txt", Encoding.UTF8.GetBytes("مرحبا\r\nHello"), MessageKind.Document },
    };

    [Theory]
    [MemberData(nameof(AllowedFiles))]
    public void Allowed_types_are_accepted(string name, byte[] content, MessageKind kind)
    {
        var accepted = Validate(name, content);
        Assert.Equal(kind, accepted.Kind);
        Assert.Equal(name, accepted.Name);
    }

    public static TheoryData<string, byte[]> DisguisedFiles => new()
    {
        { "photo.png", TestFiles.Executable },
        { "photo.jpg", TestFiles.Png },
        { "file.pdf", "<script>"u8.ToArray() },
        { "file.docx", TestFiles.Zip("xl/workbook.xml") },
        { "file.docx", "PK not really a zip"u8.ToArray() },
        { "file.doc", TestFiles.OldOffice("Workbook") },
        { "file.txt", TestFiles.Executable },
    };

    [Theory]
    [MemberData(nameof(DisguisedFiles))]
    public void Content_must_match_the_extension(string name, byte[] content) =>
        AssertRejected("fileContentMismatch", () => Validate(name, content));

    [Theory]
    [InlineData("page.html")]
    [InlineData("image.svg")]
    [InlineData("tool.exe")]
    [InlineData("photo.png.exe")]
    [InlineData("no-extension")]
    [InlineData("recording.webm")]
    public void Other_types_are_rejected(string name) =>
        AssertRejected("fileTypeNotAllowed", () => Validate(name, TestFiles.Png));

    [Fact]
    public void Size_is_limited()
    {
        var atLimit = new byte[MaxSize];
        TestFiles.Pdf.CopyTo(atLimit, 0);
        Validate("file.pdf", atLimit);
        AssertRejected("fileTooLarge", () => Validate("file.pdf", [.. atLimit, 0]));
        AssertRejected("emptyFile", () => Validate("file.pdf", []));
    }

    [Fact]
    public void Folders_are_removed_from_the_name() =>
        Assert.Equal("photo.png", Validate(@"..\..\secret/photo.png", TestFiles.Png).Name);

    [Fact]
    public void Recordings_can_exceed_the_limit_only_by_the_tolerance()
    {
        var limit = TimeSpan.FromMinutes(1);
        Assert.Equal(TimeSpan.FromSeconds(60), ValidateVoice(TestFiles.Webm(60), limit).Duration);
        Assert.Equal(TimeSpan.FromSeconds(62), ValidateVoice(TestFiles.Webm(62), limit).Duration);
        AssertRejected("recordingTooLong", () => ValidateVoice(TestFiles.Webm(63), limit));
        AssertRejected("recordingTooLong", () => ValidateVoice(TestFiles.Webm(63, headerSeconds: 1), limit));
    }

    [Fact]
    public void Recordings_without_a_limit_can_have_any_length() =>
        Assert.Equal(MessageKind.Voice, ValidateVoice(TestFiles.Webm(600), null).Kind);

    [Fact]
    public void Unreadable_recordings_are_rejected() =>
        AssertRejected("invalidRecording", () => ValidateVoice([0x1A, 0x45, 0xDF, 0xA3, 0x80], null));

    private static AcceptedFile Validate(string name, byte[] content) =>
        FileValidator.Validate(new IncomingFile(name, content, IsVoice: false), MaxSize, null);

    private static AcceptedFile ValidateVoice(byte[] content, TimeSpan? limit) =>
        FileValidator.Validate(new IncomingFile("voice.webm", content, IsVoice: true), MaxSize, limit);

    private static void AssertRejected(string code, Action action) =>
        Assert.Equal(code, Assert.Throws<ChatException>(action).Code);
}
