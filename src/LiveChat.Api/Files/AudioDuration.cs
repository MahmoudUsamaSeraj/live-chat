using System.Buffers.Binary;

namespace LiveChat.Api.Files;

/// <summary>
/// Measures a browser recording from its audio data. Browsers often leave the duration in the header empty,
/// and a client could write anything there, so the header value is never used.
/// </summary>
public static class AudioDuration
{
    /// <returns>Null when the content is not a readable recording.</returns>
    public static TimeSpan? Read(byte[] content)
    {
        try
        {
            var seconds = content.AsSpan() switch
            {
                [0x1A, 0x45, 0xDF, 0xA3, ..] => ReadWebm(content),
                [(byte)'O', (byte)'g', (byte)'g', (byte)'S', ..] => ReadOgg(content),
                [_, _, _, _, (byte)'f', (byte)'t', (byte)'y', (byte)'p', ..] => ReadMp4(content),
                _ => null,
            };
            return seconds is >= 0 and < 86_400 ? TimeSpan.FromSeconds(seconds.Value) : null;
        }
        catch (Exception exception) when (exception is ArgumentException or IndexOutOfRangeException or OverflowException)
        {
            return null; // Truncated or malformed.
        }
    }

    // ---- WebM: the time of the last audio block -------------------------------------------------

    private static double? ReadWebm(byte[] data)
    {
        const uint segment = 0x18538067, info = 0x1549A966, timecodeScale = 0x2AD7B1;
        const uint cluster = 0x1F43B675, clusterTime = 0xE7, blockGroup = 0xA0, block = 0xA1, simpleBlock = 0xA3;

        double nanosecondsPerTick = 1_000_000;
        long clusterTicks = 0;
        long? lastTicks = null;

        var position = 0;
        while (position < data.Length)
        {
            var id = ReadElementId(data, ref position);
            var size = ReadElementSize(data, ref position);

            // Step into these. Their size is often "unknown" in a live recording, and is not needed.
            if (id is segment or info or cluster or blockGroup)
            {
                continue;
            }

            // The last element can be cut off when the recorder stops.
            if (size is null || size > data.Length - position)
            {
                break;
            }

            var body = data.AsSpan(position, (int)size);
            switch (id)
            {
                case timecodeScale:
                    nanosecondsPerTick = ReadUnsigned(body);
                    break;
                case clusterTime:
                    clusterTicks = (long)ReadUnsigned(body);
                    break;
                case block or simpleBlock:
                    var track = 0;
                    ReadElementSize(body, ref track);
                    var ticks = clusterTicks + BinaryPrimitives.ReadInt16BigEndian(body[track..]);
                    lastTicks = Math.Max(lastTicks ?? 0, ticks);
                    break;
            }

            position += (int)size;
        }

        return lastTicks * nanosecondsPerTick / 1e9;
    }

    private static uint ReadElementId(ReadOnlySpan<byte> data, ref int position)
    {
        var length = VintLength(data[position]);
        ArgumentOutOfRangeException.ThrowIfGreaterThan(length, 4);
        var id = (uint)ReadUnsigned(data.Slice(position, length));
        position += length;
        return id;
    }

    /// <returns>Null for the special "unknown size" value.</returns>
    private static long? ReadElementSize(ReadOnlySpan<byte> data, ref int position)
    {
        var length = VintLength(data[position]);
        var mask = (1UL << (7 * length)) - 1;
        var value = ReadUnsigned(data.Slice(position, length)) & mask;
        position += length;
        return value == mask ? null : (long)value;
    }

    private static int VintLength(byte first)
    {
        ArgumentOutOfRangeException.ThrowIfZero(first);
        return byte.LeadingZeroCount(first) + 1;
    }

    private static ulong ReadUnsigned(ReadOnlySpan<byte> bytes)
    {
        ArgumentOutOfRangeException.ThrowIfGreaterThan(bytes.Length, 8);
        ulong value = 0;
        foreach (var b in bytes)
        {
            value = (value << 8) | b;
        }

        return value;
    }

    // ---- Ogg: the sample position of the last page ------------------------------------------------

    private static double? ReadOgg(byte[] data)
    {
        const int headerSize = 27;
        double? sampleRate = null;
        long skippedSamples = 0;
        long lastSample = -1;

        var position = 0;
        while (position + headerSize <= data.Length)
        {
            if (!data.AsSpan(position, 4).SequenceEqual("OggS"u8))
            {
                return null;
            }

            var segments = data[position + 26];
            var bodyStart = position + headerSize + segments;
            var bodySize = 0;
            foreach (var size in data.AsSpan(position + headerSize, segments))
            {
                bodySize += size;
            }

            if (sampleRate is null)
            {
                var body = data.AsSpan(bodyStart);
                if (body.StartsWith("OpusHead"u8))
                {
                    sampleRate = 48_000; // Opus positions always use this rate.
                    skippedSamples = BinaryPrimitives.ReadUInt16LittleEndian(body[10..]);
                }
                else if (body.StartsWith("\u0001vorbis"u8))
                {
                    sampleRate = BinaryPrimitives.ReadUInt32LittleEndian(body[12..]);
                }
                else
                {
                    return null;
                }
            }

            lastSample = Math.Max(lastSample, BinaryPrimitives.ReadInt64LittleEndian(data.AsSpan(position + 6)));
            position = bodyStart + bodySize;
        }

        return sampleRate > 0 && lastSample > 0 ? Math.Max(0, lastSample - skippedSamples) / sampleRate : null;
    }

    // ---- MP4: the sum of all sample durations, in the index and in fragments ------------------------

    private class Mp4Track
    {
        public uint TicksPerSecond;
        public long Ticks;
        public uint DefaultSampleTicks;
    }

    private static double? ReadMp4(byte[] data)
    {
        var tracks = new Dictionary<uint, Mp4Track>();
        var current = new Mp4Track();
        var fragmentSampleTicks = 0u;
        ReadBoxes(data);

        var lengths = tracks.Values.Where(t => t is { TicksPerSecond: > 0, Ticks: > 0 })
            .Select(t => t.Ticks / (double)t.TicksPerSecond).ToList();
        return lengths.Count > 0 ? lengths.Max() : null;

        void ReadBoxes(ReadOnlySpan<byte> boxes)
        {
            while (boxes.Length >= 8)
            {
                long size = UInt32(boxes, 0);
                var header = 8;
                if (size == 1)
                {
                    size = checked((long)BinaryPrimitives.ReadUInt64BigEndian(boxes[8..]));
                    header = 16;
                }

                if (size == 0 || size > boxes.Length)
                {
                    size = boxes.Length;
                }

                ArgumentOutOfRangeException.ThrowIfLessThan(size, header);
                ReadBox(System.Text.Encoding.ASCII.GetString(boxes.Slice(4, 4)), boxes[header..(int)size]);
                boxes = boxes[(int)size..];
            }
        }

        void ReadBox(string type, ReadOnlySpan<byte> body)
        {
            switch (type)
            {
                case "moov" or "trak" or "mdia" or "minf" or "stbl" or "mvex" or "moof" or "traf":
                    ReadBoxes(body);
                    break;
                case "tkhd":
                    current = Track(UInt32(body, body[0] == 1 ? 20 : 12));
                    break;
                case "mdhd":
                    current.TicksPerSecond = UInt32(body, body[0] == 1 ? 20 : 12);
                    break;
                case "stts":
                    for (var i = 0; i < UInt32(body, 4); i++)
                    {
                        current.Ticks += (long)UInt32(body, 8 + i * 8) * UInt32(body, 12 + i * 8);
                    }

                    break;
                case "trex":
                    Track(UInt32(body, 4)).DefaultSampleTicks = UInt32(body, 12);
                    break;
                case "tfhd":
                    ReadFragmentHeader(body);
                    break;
                case "trun":
                    ReadFragmentRun(body);
                    break;
            }
        }

        void ReadFragmentHeader(ReadOnlySpan<byte> body)
        {
            var flags = UInt32(body, 0);
            current = Track(UInt32(body, 4));
            var offset = 8 + ((flags & 0x1) != 0 ? 8 : 0) + ((flags & 0x2) != 0 ? 4 : 0);
            fragmentSampleTicks = (flags & 0x8) != 0 ? UInt32(body, offset) : current.DefaultSampleTicks;
        }

        void ReadFragmentRun(ReadOnlySpan<byte> body)
        {
            var flags = UInt32(body, 0);
            var samples = UInt32(body, 4);
            if ((flags & 0x100) == 0)
            {
                current.Ticks += (long)samples * fragmentSampleTicks;
                return;
            }

            var offset = 8 + ((flags & 0x1) != 0 ? 4 : 0) + ((flags & 0x4) != 0 ? 4 : 0);
            var fieldsPerSample = 1 + System.Numerics.BitOperations.PopCount(flags & 0xE00);
            for (var i = 0; i < samples; i++)
            {
                current.Ticks += UInt32(body, offset + i * fieldsPerSample * 4);
            }
        }

        Mp4Track Track(uint id) => tracks.TryGetValue(id, out var track) ? track : tracks[id] = new Mp4Track();
    }

    private static uint UInt32(ReadOnlySpan<byte> data, int offset) =>
        BinaryPrimitives.ReadUInt32BigEndian(data[offset..]);
}
