const request = require('supertest');
const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

// Mock the subtitle API endpoints
const createApp = () => {
  const app = express();
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  // Multer configuration for subtitle files
  const subtitlesDir = 'test-uploads/subtitles/';
  
  // Ensure test directory exists
  if (!fs.existsSync(subtitlesDir)) {
    fs.mkdirSync(subtitlesDir, { recursive: true });
  }

  const subtitleUpload = multer({
    dest: subtitlesDir,
    fileFilter: (req, file, cb) => {
      const ext = file.originalname.toLowerCase().split('.').pop();
      const allowedExts = ['srt', 'vtt', 'ass', 'ssa', 'sub', 'sbv'];
      if (allowedExts.includes(ext)) {
        cb(null, true);
      } else {
        cb(new Error('Only subtitle files (.srt, .vtt, .ass, .ssa, .sub, .sbv) are allowed'));
      }
    },
    limits: {
      fileSize: 2 * 1024 * 1024 // 2MB limit for subtitle files
    }
  });

  // Upload custom subtitle file
  app.post('/api/subtitles/upload', subtitleUpload.single('subtitleFile'), async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'No subtitle file provided' });
      }

      const { torrentHash, language, filename } = req.body;
      
      if (!torrentHash) {
        // Clean up uploaded file if no torrent hash provided
        fs.unlinkSync(req.file.path);
        return res.status(400).json({ error: 'Torrent hash is required' });
      }

      // Generate unique filename with language and timestamp
      const timestamp = Date.now();
      const originalExt = path.extname(req.file.originalname);
      const customFilename = filename || `${language || 'custom'}_${timestamp}${originalExt}`;
      const finalPath = path.join(subtitlesDir, `${torrentHash}_${customFilename}`);

      // Move file to final location
      fs.renameSync(req.file.path, finalPath);

      res.json({
        success: true,
        filename: customFilename,
        path: finalPath,
        torrentHash,
        language: language || 'custom',
        size: req.file.size
      });

    } catch (error) {
      console.error('Error uploading subtitle:', error);
      
      // Clean up file if it exists
      if (req.file && fs.existsSync(req.file.path)) {
        fs.unlinkSync(req.file.path);
      }
      
      res.status(500).json({ error: 'Failed to upload subtitle: ' + error.message });
    }
  });

  // Get custom subtitles for a torrent
  app.get('/api/subtitles/:torrentHash', (req, res) => {
    try {
      const { torrentHash } = req.params;
      const customSubtitles = [];

      // Read subtitles directory for this torrent
      if (fs.existsSync(subtitlesDir)) {
        const files = fs.readdirSync(subtitlesDir);
        
        files.forEach(file => {
          if (file.startsWith(`${torrentHash}_`)) {
            const filePath = path.join(subtitlesDir, file);
            const stats = fs.statSync(filePath);
            const ext = path.extname(file).toLowerCase();
            
            // Extract language from filename
            const filenameWithoutExt = path.basename(file, ext);
            const language = filenameWithoutExt.replace(`${torrentHash}_`, '').split('_')[0];
            
            // Extract the original filename (remove torrentHash_ prefix)
            const originalFilename = file.replace(`${torrentHash}_`, '');
            
            customSubtitles.push({
              filename: originalFilename,
              language: language || 'custom',
              size: stats.size,
              url: `/api/subtitles/${torrentHash}/${originalFilename}`,
              type: 'custom'
            });
          }
        });
      }

      res.json(customSubtitles);

    } catch (error) {
      console.error('Error getting custom subtitles:', error);
      res.status(500).json({ error: 'Failed to get custom subtitles' });
    }
  });

  // Serve custom subtitle file
  app.get('/api/subtitles/:torrentHash/:filename', (req, res) => {
    try {
      const { torrentHash, filename } = req.params;
      const filePath = path.join(subtitlesDir, `${torrentHash}_${filename}`);
      
      if (!fs.existsSync(filePath)) {
        return res.status(404).json({ error: 'Subtitle file not found' });
      }

      // Set appropriate headers
      const ext = path.extname(filename).toLowerCase();
      let contentType = 'text/plain';
      
      switch (ext) {
        case '.vtt':
          contentType = 'text/vtt';
          break;
        case '.srt':
          contentType = 'text/plain; charset=utf-8';
          break;
        case '.ass':
        case '.ssa':
          contentType = 'text/plain; charset=utf-8';
          break;
        default:
          contentType = 'text/plain; charset=utf-8';
      }

      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
      
      // Stream the file
      const fileStream = fs.createReadStream(filePath);
      fileStream.pipe(res);

    } catch (error) {
      console.error('Error serving subtitle file:', error);
      res.status(500).json({ error: 'Failed to serve subtitle file' });
    }
  });

  // Delete custom subtitle
  app.delete('/api/subtitles/:torrentHash/:filename', (req, res) => {
    try {
      const { torrentHash, filename } = req.params;
      const filePath = path.join(subtitlesDir, `${torrentHash}_${filename}`);
      
      if (!fs.existsSync(filePath)) {
        return res.status(404).json({ error: 'Subtitle file not found' });
      }

      fs.unlinkSync(filePath);

      res.json({ success: true, message: 'Subtitle deleted successfully' });

    } catch (error) {
      console.error('Error deleting subtitle:', error);
      res.status(500).json({ error: 'Failed to delete subtitle' });
    }
  });

  return app;
};

describe('Subtitle API Endpoints', () => {
  let app;

  beforeAll(() => {
    app = createApp();
  });

  afterAll(() => {
    // Clean up test files
    const testDir = 'test-uploads';
    if (fs.existsSync(testDir)) {
      fs.rmSync(testDir, { recursive: true, force: true });
    }
  });

  describe('POST /api/subtitles/upload', () => {
    test('should upload subtitle file successfully', async () => {
      const torrentHash = 'test-torrent-hash-123';
      const language = 'English';
      const filename = 'test-subtitle.srt';

      // Create a test SRT file
      const srtContent = `1
00:00:01,000 --> 00:00:04,000
Hello world!

2
00:00:05,000 --> 00:00:08,000
This is a test subtitle.`;

      const response = await request(app)
        .post('/api/subtitles/upload')
        .field('torrentHash', torrentHash)
        .field('language', language)
        .field('filename', filename)
        .attach('subtitleFile', Buffer.from(srtContent), 'test-subtitle.srt');

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.torrentHash).toBe(torrentHash);
      expect(response.body.language).toBe(language);
      expect(response.body.filename).toBe(filename);
      expect(response.body.size).toBeGreaterThan(0);
    });

    test('should reject upload without torrent hash', async () => {
      const response = await request(app)
        .post('/api/subtitles/upload')
        .field('language', 'English')
        .attach('subtitleFile', Buffer.from('test content'), 'test.srt');

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Torrent hash is required');
    });

    test('should reject upload without file', async () => {
      const response = await request(app)
        .post('/api/subtitles/upload')
        .field('torrentHash', 'test-hash')
        .field('language', 'English');

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('No subtitle file provided');
    });

    test('should reject unsupported file format', async () => {
      const response = await request(app)
        .post('/api/subtitles/upload')
        .field('torrentHash', 'test-hash')
        .field('language', 'English')
        .attach('subtitleFile', Buffer.from('test content'), 'test.txt');

      expect(response.status).toBe(500);
      expect(response.body.error).toContain('Only subtitle files');
    });

    test('should handle file size limit', async () => {
      // Create a large file (3MB)
      const largeContent = 'x'.repeat(3 * 1024 * 1024);

      const response = await request(app)
        .post('/api/subtitles/upload')
        .field('torrentHash', 'test-hash')
        .field('language', 'English')
        .attach('subtitleFile', Buffer.from(largeContent), 'large.srt');

      expect(response.status).toBe(500);
      expect(response.body.error).toContain('File too large');
    });
  });

  describe('GET /api/subtitles/:torrentHash', () => {
    test('should return empty array for non-existent torrent', async () => {
      const response = await request(app)
        .get('/api/subtitles/non-existent-hash');

      expect(response.status).toBe(200);
      expect(response.body).toEqual([]);
    });

    test('should return uploaded subtitles for torrent', async () => {
      const torrentHash = 'test-torrent-hash-456';
      
      // First upload a subtitle
      await request(app)
        .post('/api/subtitles/upload')
        .field('torrentHash', torrentHash)
        .field('language', 'Turkish')
        .field('filename', 'turkish-subtitle.srt')
        .attach('subtitleFile', Buffer.from('test content'), 'turkish-subtitle.srt');

      // Then get subtitles for this torrent
      const response = await request(app)
        .get(`/api/subtitles/${torrentHash}`);

      expect(response.status).toBe(200);
      expect(response.body).toHaveLength(1);
      expect(response.body[0].filename).toBe('turkish-subtitle.srt');
      expect(response.body[0].language).toBe('Turkish');
      expect(response.body[0].type).toBe('custom');
    });
  });

  describe('GET /api/subtitles/:torrentHash/:filename', () => {
    test('should serve subtitle file', async () => {
      const torrentHash = 'test-torrent-hash-789';
      const filename = 'served-subtitle.srt';
      const content = 'test subtitle content';

      // Upload a subtitle first
      await request(app)
        .post('/api/subtitles/upload')
        .field('torrentHash', torrentHash)
        .field('language', 'English')
        .field('filename', filename)
        .attach('subtitleFile', Buffer.from(content), filename);

      // Then serve it
      const response = await request(app)
        .get(`/api/subtitles/${torrentHash}/${filename}`);

      expect(response.status).toBe(200);
      expect(response.text).toBe(content);
      expect(response.headers['content-type']).toContain('text/plain');
    });

    test('should return 404 for non-existent file', async () => {
      const response = await request(app)
        .get('/api/subtitles/test-hash/non-existent.srt');

      expect(response.status).toBe(404);
      expect(response.body.error).toBe('Subtitle file not found');
    });
  });

  describe('DELETE /api/subtitles/:torrentHash/:filename', () => {
    test('should delete subtitle file', async () => {
      const torrentHash = 'test-torrent-hash-delete';
      const filename = 'delete-test.srt';

      // Upload a subtitle first
      await request(app)
        .post('/api/subtitles/upload')
        .field('torrentHash', torrentHash)
        .field('language', 'English')
        .field('filename', filename)
        .attach('subtitleFile', Buffer.from('test content'), filename);

      // Then delete it
      const response = await request(app)
        .delete(`/api/subtitles/${torrentHash}/${filename}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.message).toBe('Subtitle deleted successfully');
    });

    test('should return 404 when deleting non-existent file', async () => {
      const response = await request(app)
        .delete('/api/subtitles/test-hash/non-existent.srt');

      expect(response.status).toBe(404);
      expect(response.body.error).toBe('Subtitle file not found');
    });
  });
});
