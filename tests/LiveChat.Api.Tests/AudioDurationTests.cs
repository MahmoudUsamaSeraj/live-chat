using LiveChat.Api.Files;
using LiveChat.Api.Tests.Support;

namespace LiveChat.Api.Tests;

public class AudioDurationTests
{
    [Fact]
    public void Webm_without_a_duration_in_its_header_is_measured_from_its_blocks() =>
        Assert.Equal(TimeSpan.FromSeconds(12), AudioDuration.Read(TestFiles.Webm(12)));

    [Fact]
    public void A_false_duration_in_a_webm_header_is_ignored() =>
        Assert.Equal(TimeSpan.FromSeconds(300), AudioDuration.Read(TestFiles.Webm(300, headerSeconds: 5)));

    [Fact]
    public void A_webm_that_was_cut_off_is_measured_up_to_the_cut() =>
        Assert.Equal(TimeSpan.FromSeconds(11), AudioDuration.Read(TestFiles.Webm(12)[..^2]));

    [Fact]
    public void Ogg_is_measured_from_its_last_page() =>
        Assert.Equal(TimeSpan.FromSeconds(42), AudioDuration.Read(TestFiles.OggOpus(42)));

    [Fact]
    public void Mp4_is_measured_from_its_index() =>
        Assert.Equal(TimeSpan.FromSeconds(42), AudioDuration.Read(TestFiles.Mp4(42)));

    [Fact]
    public void Fragmented_mp4_is_measured_from_its_fragments() =>
        Assert.Equal(TimeSpan.FromSeconds(42), AudioDuration.Read(TestFiles.FragmentedMp4(42)));

    [Fact]
    public void Broken_content_has_no_duration()
    {
        Assert.Null(AudioDuration.Read([0x1A, 0x45, 0xDF, 0xA3, 0, 0, 0]));
        Assert.Null(AudioDuration.Read("OggS"u8.ToArray()));
        Assert.Null(AudioDuration.Read("\0\0\0\bftyp"u8.ToArray()));
        Assert.Null(AudioDuration.Read(TestFiles.Pdf));
    }
}
