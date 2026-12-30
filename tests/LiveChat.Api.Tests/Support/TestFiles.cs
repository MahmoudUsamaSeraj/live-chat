using System.Buffers.Binary;
using System.IO.Compression;
using System.Text;

namespace LiveChat.Api.Tests.Support;

/// <summary>Small files that are valid enough for the checks under test.</summary>
public static class TestFiles
{
    public static readonly byte[] Png = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 13];
    public static readonly byte[] Jpeg = [0xFF, 0xD8, 0xFF, 0xE0, 0, 16];
    public static readonly byte[] Gif = "GIF89a......"u8.ToArray();
    public static readonly byte[] Webp = "RIFF\0\0\0\0WEBPVP8 "u8.ToArray();
    public static readonly byte[] Pdf = "%PDF-1.7\n"u8.ToArray();
    public static readonly byte[] Executable = [0x4D, 0x5A, 0x90, 0, 3, 0, 0, 0];

    public static byte[] OldOffice(string stream) =>
        [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1, .. new byte[64], .. Encoding.Unicode.GetBytes(stream + "\0")];

    public static byte[] Zip(string entry)
    {
        using var stream = new MemoryStream();
        using (var zip = new ZipArchive(stream, ZipArchiveMode.Create))
        {
            zip.CreateEntry(entry);
        }

        return stream.ToArray();
    }

    /// <summary>A live WebM recording: unknown sizes, a cluster per five seconds, and a block per second.</summary>
    public static byte[] Webm(int seconds, double? headerSeconds = null)
    {
        var info = Element([0x2A, 0xD7, 0xB1], [0x0F, 0x42, 0x40]);
        if (headerSeconds is { } value)
        {
            var bytes = new byte[8];
            BinaryPrimitives.WriteDoubleBigEndian(bytes, value * 1000);
            info = [.. info, .. Element([0x44, 0x89], bytes)];
        }

        List<byte> file =
        [
            .. Element([0x1A, 0x45, 0xDF, 0xA3], []),
            0x18, 0x53, 0x80, 0x67, 0x01, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF,
            .. Element([0x15, 0x49, 0xA9, 0x66], info),
        ];
        for (var second = 0; second <= seconds; second++)
        {
            if (second % 5 == 0)
            {
                file.AddRange([0x1F, 0x43, 0xB6, 0x75, 0x01, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF]);
                file.AddRange(Element([0xE7], BigEndian((uint)second * 1000)));
            }

            var offset = (short)(second % 5 * 1000);
            file.AddRange(Element([0xA3], [0x81, (byte)(offset >> 8), (byte)offset, 0x80, 1, 2, 3]));
        }

        return [.. file];
    }

    public static byte[] OggOpus(int seconds)
    {
        const int preSkip = 312;
        byte[] head = [.. "OpusHead"u8, 1, 1, preSkip & 0xFF, preSkip >> 8, 0x80, 0xBB, 0, 0, 0, 0, 0];
        return [.. OggPage(0, head), .. OggPage(seconds * 48_000L + preSkip, new byte[100])];
    }

    /// <summary>An MP4 whose samples are listed in the index.</summary>
    public static byte[] Mp4(int seconds) => Mp4File(
        Box("stts", [.. BigEndian(0), .. BigEndian(1), .. BigEndian((uint)seconds), .. BigEndian(1000)]), []);

    /// <summary>An MP4 as browsers record it: an empty index followed by fragments of one second each.</summary>
    public static byte[] FragmentedMp4(int seconds)
    {
        var fragment = Box("moof", Box("traf",
        [
            .. Box("tfhd", [.. BigEndian(0x8), .. BigEndian(1), .. BigEndian(100)]),
            .. Box("trun", [.. BigEndian(0), .. BigEndian(10)]),
        ]));
        return Mp4File([], [.. Enumerable.Repeat(fragment, seconds).SelectMany(f => f)]);
    }

    private static byte[] Mp4File(byte[] sampleTable, byte[] rest) =>
    [
        .. Box("ftyp", "isom\0\0\0\0"u8.ToArray()),
        .. Box("moov", Box("trak",
        [
            .. Box("tkhd", [.. new byte[12], .. BigEndian(1), .. new byte[8]]),
            .. Box("mdia",
            [
                .. Box("mdhd", [.. new byte[12], .. BigEndian(1000), .. new byte[8]]),
                .. Box("minf", Box("stbl", sampleTable)),
            ]),
        ])),
        .. rest,
    ];

    private static byte[] Box(string type, byte[] body) =>
        [.. BigEndian((uint)body.Length + 8), .. Encoding.ASCII.GetBytes(type), .. body];

    private static byte[] Element(byte[] id, byte[] body) => [.. id, (byte)(0x80 | body.Length), .. body];

    private static byte[] OggPage(long position, byte[] body)
    {
        var header = new byte[28];
        "OggS"u8.CopyTo(header);
        BinaryPrimitives.WriteInt64LittleEndian(header.AsSpan(6), position);
        header[26] = 1;
        header[27] = (byte)body.Length;
        return [.. header, .. body];
    }

    private static byte[] BigEndian(uint value)
    {
        var bytes = new byte[4];
        BinaryPrimitives.WriteUInt32BigEndian(bytes, value);
        return bytes;
    }
}
