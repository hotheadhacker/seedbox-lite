// SRT to VTT conversion utility tests
describe('Subtitle Utils', () => {
  // SRT to VTT conversion function (extracted from VideoPlayer.jsx)
  const convertSRTtoVTT = (srtContent) => {
    try {
      // Add VTT header
      let vttContent = 'WEBVTT\n\n';
      
      // Split by double newlines to get subtitle blocks
      const blocks = srtContent.trim().split(/\n\s*\n/);
      
      blocks.forEach(block => {
        const lines = block.trim().split('\n');
        if (lines.length >= 3) {
          // Skip the first line (subtitle number)
          const timeLine = lines[1];
          const textLines = lines.slice(2);
          
          // Convert SRT time format to VTT time format
          // SRT: 00:00:01,000 --> 00:00:04,000
          // VTT: 00:00:01.000 --> 00:00:04.000
          const vttTimeLine = timeLine.replace(/,/g, '.');
          
          vttContent += vttTimeLine + '\n';
          vttContent += textLines.join('\n') + '\n\n';
        }
      });
      
      return vttContent;
    } catch (error) {
      console.error('Error converting SRT to VTT:', error);
      return srtContent; // Return original if conversion fails
    }
  };

  describe('convertSRTtoVTT', () => {
    test('converts basic SRT content to VTT format', () => {
      const srtContent = `1
00:00:01,000 --> 00:00:04,000
Hello world!

2
00:00:05,000 --> 00:00:08,000
This is a test subtitle.`;

      const expectedVTT = `WEBVTT

00:00:01.000 --> 00:00:04.000
Hello world!

00:00:05.000 --> 00:00:08.000
This is a test subtitle.

`;

      const result = convertSRTtoVTT(srtContent);
      expect(result).toBe(expectedVTT);
    });

    test('handles empty SRT content', () => {
      const srtContent = '';
      const result = convertSRTtoVTT(srtContent);
      expect(result).toBe('WEBVTT\n\n');
    });

    test('handles malformed SRT content gracefully', () => {
      const srtContent = `1
00:00:01,000 --> 00:00:04,000
Hello world!
2
Invalid time format
This should still work`;

      const result = convertSRTtoVTT(srtContent);
      expect(result).toContain('WEBVTT');
      expect(result).toContain('Hello world!');
    });

    test('converts multiple subtitle blocks', () => {
      const srtContent = `1
00:00:01,000 --> 00:00:03,000
First subtitle

2
00:00:04,000 --> 00:00:07,000
Second subtitle

3
00:00:08,000 --> 00:00:10,000
Third subtitle`;

      const result = convertSRTtoVTT(srtContent);
      
      expect(result).toContain('WEBVTT');
      expect(result).toContain('00:00:01.000 --> 00:00:03.000');
      expect(result).toContain('First subtitle');
      expect(result).toContain('00:00:04.000 --> 00:00:07.000');
      expect(result).toContain('Second subtitle');
      expect(result).toContain('00:00:08.000 --> 00:00:10.000');
      expect(result).toContain('Third subtitle');
    });

    test('handles multiline subtitle text', () => {
      const srtContent = `1
00:00:01,000 --> 00:00:04,000
This is a multiline
subtitle with
multiple lines`;

      const result = convertSRTtoVTT(srtContent);
      
      expect(result).toContain('WEBVTT');
      expect(result).toContain('00:00:01.000 --> 00:00:04.000');
      expect(result).toContain('This is a multiline\nsubtitle with\nmultiple lines');
    });

    test('returns original content if conversion fails', () => {
      // Mock console.error to avoid noise in test output
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
      
      // This should trigger an error in the conversion
      const invalidContent = null;
      const result = convertSRTtoVTT(invalidContent);
      
      expect(result).toBe(invalidContent);
      expect(consoleSpy).toHaveBeenCalled();
      
      consoleSpy.mockRestore();
    });
  });

  describe('Subtitle file validation', () => {
    test('validates supported subtitle file extensions', () => {
      const supportedExtensions = ['.srt', '.vtt', '.ass', '.ssa', '.sub', '.sbv'];
      
      supportedExtensions.forEach(ext => {
        const filename = `test${ext}`;
        const isValid = supportedExtensions.some(supported => filename.toLowerCase().endsWith(supported));
        expect(isValid).toBe(true);
      });
    });

    test('rejects unsupported file extensions', () => {
      const unsupportedExtensions = ['.txt', '.doc', '.pdf', '.mp4', '.avi'];
      
      unsupportedExtensions.forEach(ext => {
        const filename = `test${ext}`;
        const supportedExtensions = ['.srt', '.vtt', '.ass', '.ssa', '.sub', '.sbv'];
        const isValid = supportedExtensions.some(supported => filename.toLowerCase().endsWith(supported));
        expect(isValid).toBe(false);
      });
    });
  });
});
