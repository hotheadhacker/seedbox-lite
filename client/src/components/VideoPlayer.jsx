import React, { useState, useRef, useEffect, useCallback } from 'react';
import { 
  Play, 
  Pause, 
  Volume2, 
  VolumeX, 
  Maximize, 
  SkipBack, 
  SkipForward,
  Settings,
  Download,
  Loader2,
  Users,
  Activity,
  Wifi,
  WifiOff,
  TrendingUp,
  TrendingDown,
  Subtitles,
  Languages,
  Search,
  Globe,
  X,
  Minimize2,
  Upload,
  FileText
} from 'lucide-react';
import { config } from '../config/environment';
import progressService from '../services/progressService';
import './VideoPlayer.css';

// Subtitle Upload Form Component
const SubtitleUploadForm = ({ onUpload, uploading, onCancel }) => {
  const [selectedFile, setSelectedFile] = useState(null);
  const [language, setLanguage] = useState('English');
  const [filename, setFilename] = useState('');
  const fileInputRef = useRef(null);

  const handleFileSelect = (event) => {
    const file = event.target.files[0];
    if (file) {
      setSelectedFile(file);
      if (!filename) {
        setFilename(file.name);
      }
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (selectedFile && language) {
      await onUpload(selectedFile, language, filename);
    }
  };

  const supportedFormats = ['.srt', '.vtt', '.ass', '.ssa', '.sub', '.sbv'];

  return (
    <form onSubmit={handleSubmit} className="subtitle-upload-form">
      <div className="upload-section">
        <label className="upload-label">
          <div className="upload-area">
            <Upload size={32} />
            <span>Choose Subtitle File</span>
            <p>Supported formats: {supportedFormats.join(', ')}</p>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept={supportedFormats.join(',')}
            onChange={handleFileSelect}
            className="file-input"
          />
        </label>
        
        {selectedFile && (
          <div className="selected-file">
            <FileText size={16} />
            <span>{selectedFile.name}</span>
            <span className="file-size">({(selectedFile.size / 1024).toFixed(1)} KB)</span>
          </div>
        )}
      </div>

      <div className="upload-fields">
        <div className="field-group">
          <label htmlFor="language">Language:</label>
          <select
            id="language"
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            required
          >
            <option value="English">English</option>
            <option value="Turkish">Turkish</option>
            <option value="Spanish">Spanish</option>
            <option value="French">French</option>
            <option value="German">German</option>
            <option value="Italian">Italian</option>
            <option value="Portuguese">Portuguese</option>
            <option value="Russian">Russian</option>
            <option value="Japanese">Japanese</option>
            <option value="Korean">Korean</option>
            <option value="Chinese">Chinese</option>
            <option value="Arabic">Arabic</option>
            <option value="Hindi">Hindi</option>
            <option value="Other">Other</option>
          </select>
        </div>

        <div className="field-group">
          <label htmlFor="filename">Filename (optional):</label>
          <input
            id="filename"
            type="text"
            value={filename}
            onChange={(e) => setFilename(e.target.value)}
            placeholder="Leave empty to use original name"
          />
        </div>
      </div>

      <div className="upload-actions">
        <button
          type="button"
          onClick={onCancel}
          className="cancel-button"
          disabled={uploading}
        >
          Cancel
        </button>
        <button
          type="submit"
          className="upload-button"
          disabled={!selectedFile || uploading}
        >
          {uploading ? (
            <>
              <Loader2 size={16} className="spinning" />
              Uploading...
            </>
          ) : (
            <>
              <Upload size={16} />
              Upload Subtitle
            </>
          )}
        </button>
      </div>
    </form>
  );
};

const VideoPlayer = ({ 
  src, 
  title, 
  onTimeUpdate, 
  onProgress, 
  initialTime = 0, 
  torrentHash = null,
  fileIndex = null,
  onClose = null
}) => {
  const videoRef = useRef(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [isLoading, setIsLoading] = useState(true);
  const [buffered, setBuffered] = useState(0);
  const [bufferRanges, setBufferRanges] = useState([]);
  const [instantPlayEnabled, setInstantPlayEnabled] = useState(true);
  const [bufferVisualization, setBufferVisualization] = useState({
    ahead: 0,
    behind: 0,
    total: 0,
    percentage: 0
  });
  const [playbackRate, setPlaybackRate] = useState(1);
  const [showSettings, setShowSettings] = useState(false);
  
  // Progress tracking states
  const [showResumeDialog, setShowResumeDialog] = useState(false);
  const [resumeData, setResumeData] = useState(null);
  const [hasShownResumeDialog, setHasShownResumeDialog] = useState(false);
  const [hasAppliedInitialTime, setHasAppliedInitialTime] = useState(false);
  
  // Subtitle/CC support
  const [availableSubtitles, setAvailableSubtitles] = useState([]);
  const [onlineSubtitles, setOnlineSubtitles] = useState([]);
  const [customSubtitles, setCustomSubtitles] = useState([]);
  const [currentSubtitle, setCurrentSubtitle] = useState(null);
  const [showSubtitleMenu, setShowSubtitleMenu] = useState(false);
  const [subtitlesEnabled, setSubtitlesEnabled] = useState(false);
  const [isSearchingOnline, setIsSearchingOnline] = useState(false);
  const [showUploadDialog, setShowUploadDialog] = useState(false);
  const [uploadingSubtitle, setUploadingSubtitle] = useState(false);
  
  // Enhanced torrent/streaming states
  const [torrentStats, setTorrentStats] = useState({
    peers: 0,
    downloadSpeed: 0,
    uploadSpeed: 0,
    progress: 0,
    downloaded: 0,
    total: 0,
    isConnected: false
  });
  const [bufferHealth, setBufferHealth] = useState(0);
  const [networkStatus, setNetworkStatus] = useState('connecting');
  const [showTorrentStats, setShowTorrentStats] = useState(true);
  
  const controlsTimeoutRef = useRef(null);
  const statsIntervalRef = useRef(null);
  const lastTapTimeRef = useRef(0);
  const tapCountRef = useRef(0);

  // Fetch real-time torrent statistics
  const fetchTorrentStats = useCallback(async () => {
    if (!torrentHash) return;
    
    try {
      const response = await fetch(config.getTorrentUrl(torrentHash, 'stats'));
      if (response.ok) {
        const stats = await response.json();
        setTorrentStats(stats);
        setNetworkStatus(stats.peers > 0 ? 'connected' : 'seeking');
        
        // Calculate buffer health based on download speed vs playback
        if (videoRef.current && stats.downloadSpeed > 0) {
          const currentBitrate = videoRef.current.playbackRate * 1024 * 1024; // Estimate
          const health = Math.min(100, (stats.downloadSpeed / currentBitrate) * 100);
          setBufferHealth(health);
        }
      }
    } catch (error) {
      console.warn('Failed to fetch torrent stats:', error);
      setNetworkStatus('disconnected');
    }
  }, [torrentHash]);

  // Enhanced buffer monitoring for instant streaming
  const updateBufferedProgress = useCallback(() => {
    if (!videoRef.current) return;
    
    const video = videoRef.current;
    const buffered = video.buffered;
    const currentTime = video.currentTime;
    const duration = video.duration;
    
    if (buffered.length > 0 && duration) {
      const ranges = [];
      let bufferedEnd = 0;
      let bufferAhead = 0;
      let bufferBehind = 0;
      
      // Calculate all buffered ranges
      for (let i = 0; i < buffered.length; i++) {
        const start = buffered.start(i);
        const end = buffered.end(i);
        ranges.push({ start, end });
        
        // Find buffer ahead of current position
        if (start <= currentTime && end > currentTime) {
          bufferAhead = end - currentTime;
          bufferedEnd = end;
        }
        
        // Find buffer behind current position  
        if (end <= currentTime) {
          bufferBehind += (end - start);
        }
        
        // Track maximum buffered position
        if (end > bufferedEnd) {
          bufferedEnd = end;
        }
      }
      
      const bufferedPercent = (bufferedEnd / duration) * 100;
      const totalBuffered = bufferAhead + bufferBehind;
      
      setBuffered(bufferedPercent);
      setBufferRanges(ranges);
      setBufferVisualization({
        ahead: bufferAhead,
        behind: bufferBehind,
        total: totalBuffered,
        percentage: Math.round((totalBuffered / duration) * 100)
      });
      
      // Calculate buffer health for instant play decisions
      const minBufferForPlay = 3; // 3 seconds minimum
      const healthScore = Math.min(100, (bufferAhead / minBufferForPlay) * 100);
      setBufferHealth(healthScore);
    }
  }, []);

  // Initialize stats polling when torrent hash is available
  useEffect(() => {
    if (torrentHash && !statsIntervalRef.current) {
      fetchTorrentStats(); // Initial fetch
      statsIntervalRef.current = setInterval(fetchTorrentStats, 2000); // Update every 2s
    }
    
    return () => {
      if (statsIntervalRef.current) {
        clearInterval(statsIntervalRef.current);
        statsIntervalRef.current = null;
      }
    };
  }, [torrentHash, fetchTorrentStats]);

  // Fetch available subtitle files from torrent
  const fetchSubtitles = useCallback(async () => {
    if (!torrentHash) {
      console.log('VideoPlayer: No torrentHash provided for subtitle fetching');
      return;
    }
    
    console.log('VideoPlayer: Fetching subtitles for torrent:', torrentHash);
    
    try {
      const response = await fetch(config.getTorrentUrl(torrentHash, 'files'));
      if (response.ok) {
        const files = await response.json();
        console.log('VideoPlayer: Fetched files:', files.length);
        
        // Filter subtitle files (common extensions)
        const subtitleFiles = files.filter(file => {
          const ext = file.name.toLowerCase().split('.').pop();
          return ['srt', 'vtt', 'ass', 'ssa', 'sub', 'sbv'].includes(ext);
        }).map(file => ({
          ...file,
          language: extractLanguageFromFilename(file.name),
          url: config.getDownloadUrl(torrentHash, file.index)
        }));
        
        console.log('VideoPlayer: Found subtitle files:', subtitleFiles.length, subtitleFiles);
        setAvailableSubtitles(subtitleFiles);
      } else {
        console.error('VideoPlayer: Failed to fetch files, status:', response.status);
      }
    } catch (error) {
      console.warn('VideoPlayer: Failed to fetch subtitles:', error);
    }
  }, [torrentHash]);

  // Fetch custom subtitles
  const fetchCustomSubtitles = useCallback(async () => {
    if (!torrentHash) {
      console.log('VideoPlayer: No torrentHash provided for custom subtitle fetching');
      return;
    }
    
    console.log('VideoPlayer: Fetching custom subtitles for torrent:', torrentHash);
    console.log('VideoPlayer: API URL:', `${config.apiBaseUrl}/api/subtitles/${torrentHash}`);
    
    try {
      const response = await fetch(`${config.apiBaseUrl}/api/subtitles/${torrentHash}`);
      console.log('VideoPlayer: Custom subtitle response status:', response.status);
      
      if (response.ok) {
        const customSubtitles = await response.json();
        console.log('VideoPlayer: Found custom subtitles:', customSubtitles.length, customSubtitles);
        setCustomSubtitles(customSubtitles);
      } else {
        const errorText = await response.text();
        console.error('VideoPlayer: Failed to fetch custom subtitles, status:', response.status, 'error:', errorText);
      }
    } catch (error) {
      console.warn('VideoPlayer: Failed to fetch custom subtitles:', error);
    }
  }, [torrentHash]);

  // Extract language from subtitle filename
  const extractLanguageFromFilename = (filename) => {
    const languageMap = {
      'eng': 'English',
      'spa': 'Spanish', 
      'fre': 'French',
      'ger': 'German',
      'ita': 'Italian',
      'por': 'Portuguese',
      'rus': 'Russian',
      'jpn': 'Japanese',
      'kor': 'Korean',
      'chi': 'Chinese',
      'ara': 'Arabic',
      'hin': 'Hindi',
      'tha': 'Thai',
      'tur': 'Turkish',
      'dut': 'Dutch',
      'swe': 'Swedish',
      'nor': 'Norwegian',
      'dan': 'Danish',
      'fin': 'Finnish',
      'pol': 'Polish',
      'cze': 'Czech',
      'hun': 'Hungarian',
      'gre': 'Greek',
      'heb': 'Hebrew',
      'rum': 'Romanian',
      'sdh': 'English (SDH)'
    };

    const name = filename.toLowerCase();
    
    // Look for language codes in filename
    for (const [code, language] of Object.entries(languageMap)) {
      if (name.includes(code)) {
        return language;
      }
    }
    
    // Check for full language names
    for (const language of Object.values(languageMap)) {
      if (name.includes(language.toLowerCase())) {
        return language;
      }
    }
    
    return 'Unknown';
  };

  // Fetch subtitles when torrent hash is available
  useEffect(() => {
    console.log('VideoPlayer: torrentHash changed:', torrentHash);
    if (torrentHash) {
      fetchSubtitles();
      fetchCustomSubtitles();
    }
  }, [torrentHash, fetchSubtitles, fetchCustomSubtitles]);

  // Auto-enable subtitles when they are loaded
  useEffect(() => {
    const video = videoRef.current;
    if (video && video.textTracks.length > 0) {
      const textTrack = video.textTracks[0];
      if (textTrack.mode !== 'showing') {
        console.log('Auto-enabling subtitles');
        textTrack.mode = 'showing';
        setSubtitlesEnabled(true);
      }
    }
  }, [currentSubtitle]);

  // Search for online subtitles based on filename
  const searchOnlineSubtitles = useCallback(async (filename) => {
    if (!filename) return;
    
    setIsSearchingOnline(true);
    console.log('VideoPlayer: Searching online subtitles for:', filename);
    
    try {
      // Extract movie/show name from filename
      const cleanName = extractMediaName(filename);
      console.log('VideoPlayer: Extracted media name:', cleanName);
      
      // Call our backend to search for subtitles
      const response = await fetch('/api/subtitles/search', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          query: cleanName,
          filename: filename
        })
      });
      
      if (response.ok) {
        const results = await response.json();
        console.log('VideoPlayer: Found online subtitles:', results.length);
        setOnlineSubtitles(results);
      } else {
        console.error('VideoPlayer: Failed to search online subtitles:', response.status);
        setOnlineSubtitles([]);
      }
    } catch (error) {
      console.error('VideoPlayer: Error searching online subtitles:', error);
      setOnlineSubtitles([]);
    } finally {
      setIsSearchingOnline(false);
    }
  }, []);

  // Load online subtitle
  const loadOnlineSubtitle = useCallback(async (subtitle) => {
    try {
      console.log(`📥 Loading online subtitle: ${subtitle.language} from ${subtitle.source}`);
      
      const downloadUrl = `/api/subtitles/download?url=${encodeURIComponent(subtitle.url)}&language=${encodeURIComponent(subtitle.language)}`;
      const response = await fetch(downloadUrl);
      
      if (!response.ok) {
        throw new Error(`Download failed: ${response.status}`);
      }
      
      const subtitleContent = await response.text();
      
      // Create a blob URL for the subtitle
      const blob = new Blob([subtitleContent], { type: 'text/plain' });
      const subtitleUrl = URL.createObjectURL(blob);
      
      // Add subtitle track to video
      const track = document.createElement('track');
      track.kind = 'subtitles';
      track.label = `${subtitle.language} (${subtitle.source})`;
      track.srclang = subtitle.language.toLowerCase().substring(0, 2);
      track.src = subtitleUrl;
      track.default = true;
      
      // Remove existing tracks
      const existingTracks = videoRef.current.querySelectorAll('track');
      existingTracks.forEach(track => track.remove());
      
      videoRef.current.appendChild(track);
      
      console.log(`✅ Loaded online subtitle: ${subtitle.language}`);
      
    } catch (error) {
      console.error('Error loading online subtitle:', error);
    }
  }, []);

  // Upload custom subtitle
  const uploadCustomSubtitle = useCallback(async (file, language, filename) => {
    if (!torrentHash) {
      console.error('No torrent hash available for subtitle upload');
      return;
    }

    setUploadingSubtitle(true);
    
    try {
      const formData = new FormData();
      formData.append('subtitleFile', file);
      formData.append('torrentHash', torrentHash);
      formData.append('language', language);
      formData.append('filename', filename);

      const response = await fetch(`${config.apiBaseUrl}/api/subtitles/upload`, {
        method: 'POST',
        body: formData
      });

      if (response.ok) {
        const result = await response.json();
        console.log('Subtitle uploaded successfully:', result);
        
        // Refresh custom subtitles
        await fetchCustomSubtitles();
        
        // Close upload dialog
        setShowUploadDialog(false);
        
        // Show success message
        alert('Subtitle uploaded successfully!');
        
        return result;
      } else {
        const error = await response.json();
        throw new Error(error.error || 'Upload failed');
      }
    } catch (error) {
      console.error('Error uploading subtitle:', error);
      alert(`Subtitle upload failed: ${error.message}`);
    } finally {
      setUploadingSubtitle(false);
    }
  }, [torrentHash, fetchCustomSubtitles]);

  // Convert SRT to VTT format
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

  // Extract clean media name from filename
  const extractMediaName = (filename) => {
    // Remove file extension
    let name = filename.replace(/\.[^/.]+$/, '');
    
    // Remove common video quality markers
    name = name.replace(/\b(720p|1080p|1440p|2160p|4K|HD|CAM|TS|TC|SCR|DVDSCR|DVDRIP|HDTV|PDTV|DSR|WORKPRINT|VHS|TV|TVRIP|VOD|WEB-DL|WEBDL|WEBRip|WEB-Rip|BluRay|BDRip|BRRip|HDCAM|HDTS|DVDR|R3|R5|R6|PPVRIP|REMUX)\b/gi, '');
    
    // Remove common group tags
    name = name.replace(/\b(YIFY|YTS|RARBG|EZTV|ETTV|TorrentGalaxy|1337x|CMRG|FGT|CHD|HDChina|WiKi|DON|NTb|DIMENSION|LOL|ASAP|SVA|KILLERS|ROVERS|RARBG|SPARKS|TBS|CRiMSON|AMRAP|CTU|FoV|JYK|GECKOS|IMMERSE|DRONES|AMIABLE|playBD|decibeL|EA|EbP|ESiR|EXViD|FxM|FZERO|GECKOS|GFY|GoGo|mSD|NeDiVx|nmd|PUKKA|QiM|RUBY|SAiMORNY|SHUTTIT|SiRiUS|UKB5|WAF|x0r|YMG|ZOOE|APL|ARAXIAL|DEViSE|DiSPOSABLE|DVL|EwDp|FFNDVD|FRAGMENT|Larceny|MESS|MOKONA|nVID|REAKTOR|REWARD|RUSH|Replica|SECTOR7|Skazhutin|STUCK|SWTYBLZ|TLF|Waf4rr0k|WAR|WISDOM|YARN|ZmN|iMBT|pov|xxop|KLAXXON|SAPHiRE|TOPAZ|CiNEFiLE|Japhson|KiMCHi|LLoRd|mfcorrea|NaRaYa|Noir|PRODJi|PSYCHD|pukka|QaFoNE|RayRep|SECTOR7|SiNK|ViTE|WAF|WASTE|x0r|YIFY|3LT0N|4yEo|Ac3|ADTRG|AFG|AGRY|AKRAKEN|ALANiS|AliKaDee|ALLiANCE|AMIABLE|AN0NYM0US|AOV|ARK01|ARROW|AXiNE|BestDivX|BIB|BINGO|BRMP|BTSFilms|Bushi|CaKePiPe|CD1|CD2|Cd3|CdRip|CHiCaNo|CiCXXX|CLUE|CNXP|CODEiNE|compcompletos|CopStuff|CPOTT|CPUL|CrAcKrOoKz|CRF|CRiSC|CRiTiCAL|CRYS|CTU|DaBaum|DarkScene|DataHead|DCS|DEF|DELUCIDATION|DeWMaN|DHD|DiAMOND|DiSSOLVE|DivXNL|DMZ|DON|DROiD|DTL|DTS|DVDFab|DVDnL|DVL|DXO|e.t.|EB|EbP|ECI|ELiA|EMERALD|EmX|EncodeLounge|ENTiTY|EPiK|ESiR|ETM|EVL|EwDp|ExtraScene|FARG|FASTSUB|Fertili|FiHTV|FiNaLe|FLoW|FnF|FooKaS|FOR|Forest|FoREST|FoRM|FoV|FRAGMENT|FuN|FXG|Ganool|GAZ|GBM|GDB|GHoST|GIBBY|GNome|GoGo|HaB|HACKS|HANDJOB|HigH|HSBS|idMKv|iGNiTiON|iGNORANT|iHD|iLG|IMB|INSPiRAL|IRANiAN|iRiSH|iron|iTALiAN|iTS|iXA|JAV|KeepFRDS|KiCKAZZ|KNiGHTS|KODAK|Krautspatzen|LANR|LAP|Lat|Lbtag|LIME|LiNKLE|LiViNG|LLG|LoRD|LoVE|LTRG|LTT|Lu|m1080p|M7PLuS|maz123|METiS|MF|MFCORREA|MIFUNE|MoH|MOLECULE|MOViEFiNATiCS|MOViERUSH|MP3|mSD|MSTV|MTB|Multi|MURPHYDVD|Mx|MYSTIC|NaRaYa|nCRO|NEMESIS|nEO|NESSUNDA|NETWORK|NFO|NhaNc3|NIKAPBDK|NineDragons|Nitrous|Noir|NORDiC|NOTiOS|NOX|nTrO|OCW|Otwieracz|P2P|PARTYBOY|PBDA|PHOCiS|PHOENA|PKF|PLAY|PLEX|PODiUM|POiNT|POISON|pov|PRE|PREMiUM|PRISM|PRoDJi|PROPER|PROVOKE|PSV|Pt|PUKKA|Pure|PYRo|QaFoNE|RAZZ|REAdNFO|REALLY|RECODED|REFiNED|ReleaseLounge|RENTS|REPLICA|REPTiLE|RETAiL|REVEiLLE|RFB|RG|Rio|RMVB|RNT|ROFL|RsL|RSG|RUBY|RUS|rydal|S4A|SAPHiRE|SAZ|SCOrp|ScREEN|SDDAZ|SDE|SDO|SECTOR7|SEEDiG|ShAaNiG|SHITBUSTERS|SHORTBREHD|SiLK|SiNG|SkAzHuTiN|SKiP|Slay3R|SMY|SPARKS|SPiKET|SPOOKS|SQU|SSDD|STUCK|SUBTiTLES|SUNLiGHT|SUPES|SVD|SWAGGERNAUT|SYNDiCATE|T00NG0D|TANTRiC|TBS|TDF|TDRS|TEAM|Tekno|Tenebrous|TFE|THeRe|THuG|TIKO|TimMm|TLF|TmG|ToK|TOPAZ|TRUEFRENCH|TSR|TWiZTED|TyL|uC|UKB5|UNRATED|UPiNSMOKE|UsaBit|URANiME|Vei|VeZ|ViP3R|VOLTAGE|WAWA|WAZ|WeLD|WiM|WOMBAT|WORKPRINT|WPi|WRD|WTF|XPLORE|XSHD|XTiNE|XViD|YAGO|YiFF|YOUNiVERSE|ZENTAROS|ZeaL|Zeus|ZMN|ZONE|ZoNE|ZZGtv|Rets|ARABiC|aXXo|BadTasteRecords|cOOt|DVDScr|FiH|GOM|LAP|LOMO|LUMiX|MbS|MEAPO|NEMOORTV|NoGroup|NwC|ORC|PTNK|REALiTY|SAMPLE|SYNDiCATE|TELESYNC|ToMpDaWg|TS|UnKnOwN|VECTORPDA|VH|ViSiON|Vomit|WRD|x264|XviD|BDRip|1080p|720p)\b/gi, '');
    
    // Remove years in parentheses
    name = name.replace(/\(\d{4}\)/g, '');
    
    // Remove brackets and their contents
    name = name.replace(/\[.*?\]/g, '');
    
    // Replace dots, dashes, underscores with spaces
    name = name.replace(/[._-]/g, ' ');
    
    // Remove extra spaces and trim
    name = name.replace(/\s+/g, ' ').trim();
    
    return name;
  };

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const handleLoadedMetadata = () => {
      setDuration(video.duration);
      setIsLoading(false);
      
      // Set initial time after metadata is loaded
      if (initialTime > 0 && !hasAppliedInitialTime) {
        console.log('⏰ Resuming video at:', initialTime + 's');
        video.currentTime = initialTime;
        setCurrentTime(initialTime);
        setHasAppliedInitialTime(true);
      }
      
      // Check for saved progress and show resume dialog
      // Only show dialog if no initialTime was provided (auto-resume)
      if (torrentHash && fileIndex !== null && !hasShownResumeDialog && initialTime === 0) {
        const resumeInfo = progressService.shouldResumeVideo(torrentHash, fileIndex);
        if (resumeInfo) {
          console.log('📋 Showing resume dialog for:', resumeInfo);
          setResumeData(resumeInfo);
          setShowResumeDialog(true);
        }
        setHasShownResumeDialog(true);
      }
    };

    const handleTimeUpdate = () => {
      const newTime = video.currentTime;
      setCurrentTime(newTime);
      updateBufferedProgress();
      onTimeUpdate?.(newTime);
      
      // Save progress every 5 seconds
      if (torrentHash && fileIndex !== null && video.duration > 0) {
        const now = Date.now();
        if (!video.progressSaveTimer || now - video.progressSaveTimer > 5000) {
          progressService.saveProgress(torrentHash, fileIndex, newTime, video.duration, title);
          video.progressSaveTimer = now;
        }
      }
    };

    const handleProgress = () => {
      updateBufferedProgress();
      if (video.buffered.length > 0) {
        const bufferedEnd = video.buffered.end(video.buffered.length - 1);
        const bufferedPercent = (bufferedEnd / video.duration) * 100;
        onProgress?.(bufferedPercent);
      }
    };

    const handleWaiting = () => setIsLoading(true);
    const handleCanPlay = () => {
      setIsLoading(false);
      // Only try setting initial time when the video can play if we haven't done it yet
      if (initialTime > 0 && !hasAppliedInitialTime && Math.abs(video.currentTime - initialTime) > 1) {
        console.log('🎬 CanPlay: Resuming video at:', initialTime + 's');
        video.currentTime = initialTime;
        setCurrentTime(initialTime);
        setHasAppliedInitialTime(true);
      }
    };
    const handleCanPlayThrough = () => setIsLoading(false);

    // Handle video seeking for subtitle sync
    const handleSeeked = () => {
      console.log('Video seeked to:', video.currentTime);
      // Subtitles should automatically sync with video time
      // No need to manually manipulate currentTime
    };

    video.addEventListener('loadedmetadata', handleLoadedMetadata);
    video.addEventListener('timeupdate', handleTimeUpdate);
    video.addEventListener('progress', handleProgress);
    video.addEventListener('waiting', handleWaiting);
    video.addEventListener('canplay', handleCanPlay);
    video.addEventListener('canplaythrough', handleCanPlayThrough);
    video.addEventListener('seeked', handleSeeked);

    return () => {
      video.removeEventListener('loadedmetadata', handleLoadedMetadata);
      video.removeEventListener('timeupdate', handleTimeUpdate);
      video.removeEventListener('progress', handleProgress);
      video.removeEventListener('waiting', handleWaiting);
      video.removeEventListener('canplay', handleCanPlay);
      video.removeEventListener('canplaythrough', handleCanPlayThrough);
      video.removeEventListener('seeked', handleSeeked);
    };
  }, [src, initialTime, onTimeUpdate, onProgress, updateBufferedProgress, torrentHash, fileIndex, title, hasShownResumeDialog, hasAppliedInitialTime]);

  // Mobile video initialization
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
    
    if (isMobile) {
      // Mobile-specific video event handlers
      const handleLoadStart = () => {
        console.log('📱 Mobile: Video load started');
        setIsLoading(true);
      };

      const handleCanPlay = () => {
        console.log('📱 Mobile: Video can play');
        setIsLoading(false);
      };

      const handleWaiting = () => {
        console.log('📱 Mobile: Video waiting for data');
        setIsLoading(true);
      };

      const handleStalled = () => {
        console.log('📱 Mobile: Video stalled, retrying...');
        setIsLoading(true);
        // On mobile, try to reload the video source if it stalls
        setTimeout(() => {
          if (video.paused && !isPlaying) {
            video.load();
          }
        }, 2000);
      };

      const handleError = (e) => {
        console.error('📱 Mobile video error:', e);
        setIsLoading(false);
        // Try to recover from error
        setTimeout(() => {
          video.load();
        }, 1000);
      };

      video.addEventListener('loadstart', handleLoadStart);
      video.addEventListener('canplay', handleCanPlay);
      video.addEventListener('waiting', handleWaiting);
      video.addEventListener('stalled', handleStalled);
      video.addEventListener('error', handleError);

      return () => {
        video.removeEventListener('loadstart', handleLoadStart);
        video.removeEventListener('canplay', handleCanPlay);
        video.removeEventListener('waiting', handleWaiting);
        video.removeEventListener('stalled', handleStalled);
        video.removeEventListener('error', handleError);
      };
    }
  }, [src, isPlaying]);

  // Fullscreen event listeners for mobile compatibility
  useEffect(() => {
    const handleFullscreenChange = () => {
      const isCurrentlyFullscreen = !!(
        document.fullscreenElement ||
        document.webkitFullscreenElement ||
        document.mozFullScreenElement ||
        document.msFullscreenElement
      );
      setIsFullscreen(isCurrentlyFullscreen);
    };

    // iOS Safari specific fullscreen events
    const handleWebkitFullscreenChange = () => {
      const video = videoRef.current;
      if (video) {
        const isVideoFullscreen = video.webkitDisplayingFullscreen;
        setIsFullscreen(isVideoFullscreen);
      }
    };

    // Add event listeners for all browser prefixes
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    document.addEventListener('mozfullscreenchange', handleFullscreenChange);
    document.addEventListener('MSFullscreenChange', handleFullscreenChange);
    
    // iOS Safari specific
    const video = videoRef.current;
    if (video) {
      video.addEventListener('webkitbeginfullscreen', () => setIsFullscreen(true));
      video.addEventListener('webkitendfullscreen', () => setIsFullscreen(false));
    }

    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
      document.removeEventListener('mozfullscreenchange', handleFullscreenChange);
      document.removeEventListener('MSFullscreenChange', handleFullscreenChange);
      
      if (video) {
        video.removeEventListener('webkitbeginfullscreen', () => setIsFullscreen(true));
        video.removeEventListener('webkitendfullscreen', () => setIsFullscreen(false));
      }
    };
  }, []);

  // Mobile viewport optimization for fullscreen
  useEffect(() => {
    const optimizeMobileViewport = () => {
      // Ensure viewport meta tag allows user scaling for fullscreen
      let viewportMeta = document.querySelector('meta[name="viewport"]');
      if (!viewportMeta) {
        viewportMeta = document.createElement('meta');
        viewportMeta.name = 'viewport';
        document.head.appendChild(viewportMeta);
      }
      
      if (isFullscreen) {
        // Optimize for fullscreen - allow zooming and remove address bar
        viewportMeta.content = 'width=device-width, initial-scale=1, maximum-scale=5, user-scalable=yes, minimal-ui, viewport-fit=cover';
        
        // Additional mobile Safari optimizations
        if (/iPhone|iPad|iPod/i.test(navigator.userAgent)) {
          // Force viewport recalculation
          window.scrollTo(0, 1);
          setTimeout(() => {
            window.scrollTo(0, 0);
            // Trigger a resize to ensure fullscreen
            window.dispatchEvent(new Event('resize'));
          }, 100);
        }
      } else {
        // Reset viewport for normal viewing
        viewportMeta.content = 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no';
      }
    };

    optimizeMobileViewport();
  }, [isFullscreen]);

  // Optimized play/pause for mobile and instant streaming
  const togglePlay = async () => {
    if (!videoRef.current) return;

    try {
      if (isPlaying) {
        videoRef.current.pause();
        setIsPlaying(false);
      } else {
        const video = videoRef.current;
        
        // Mobile-specific optimizations
        const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
        
        if (isMobile) {
          // For mobile devices, ensure we have user interaction before playing
          try {
            // Start loading the video if not already loaded
            if (video.readyState < 2) { // HAVE_CURRENT_DATA
              video.load();
              setIsLoading(true);
              
              // Wait for enough data to start playing
              await new Promise((resolve, reject) => {
                const timeout = setTimeout(() => reject(new Error('Timeout')), 10000);
                
                const onCanPlay = () => {
                  clearTimeout(timeout);
                  video.removeEventListener('canplay', onCanPlay);
                  video.removeEventListener('error', onError);
                  setIsLoading(false);
                  resolve();
                };
                
                const onError = (e) => {
                  clearTimeout(timeout);
                  video.removeEventListener('canplay', onCanPlay);
                  video.removeEventListener('error', onError);
                  setIsLoading(false);
                  reject(e);
                };
                
                video.addEventListener('canplay', onCanPlay);
                video.addEventListener('error', onError);
              });
            }
            
            // Play with mobile-specific handling
            const playPromise = video.play();
            if (playPromise !== undefined) {
              await playPromise;
              setIsPlaying(true);
            }
          } catch (error) {
            console.warn('Mobile playback failed, trying fallback:', error);
            setIsLoading(false);
            
            // Fallback: simple play attempt
            try {
              await video.play();
              setIsPlaying(true);
            } catch (fallbackError) {
              console.error('Video playback failed:', fallbackError);
              setIsLoading(false);
            }
          }
        } else {
          // Desktop playback with buffering check
          const buffered = video.buffered;
          const currentTime = video.currentTime;
          
          // Check for instant play capability
          let canPlayInstantly = false;
          
          if (buffered.length > 0) {
            for (let i = 0; i < buffered.length; i++) {
              const start = buffered.start(i);
              const end = buffered.end(i);
              
              // Check if current position has any buffered data
              if (start <= currentTime && end > currentTime) {
                // For instant streaming, require minimal buffer (1 second)
                if (end - currentTime >= 1) {
                  canPlayInstantly = true;
                  break;
                }
              }
            }
          }
          
          // Desktop instant play logic
          if (canPlayInstantly || bufferHealth > 30 || instantPlayEnabled) {
            try {
              await video.play();
              setIsPlaying(true);
              setIsLoading(false);
            } catch (playError) {
              console.log('Instant play failed, buffering...', playError);
              setIsLoading(true);
              // Retry after a short buffer
              setTimeout(async () => {
                try {
                  await video.play();
                  setIsPlaying(true);
                  setIsLoading(false);
                } catch (retryError) {
                  console.log('Retry play failed:', retryError);
                  setIsLoading(false);
                }
              }, 1000);
            }
          } else {
            // Show loading state while building initial buffer
            setIsLoading(true);
            console.log('Building buffer for smooth playback...');
            
            // Try to play after minimal buffer is ready
            setTimeout(() => {
              if (videoRef.current && !isPlaying) {
                videoRef.current.play().then(() => {
                  setIsPlaying(true);
                  setIsLoading(false);
                }).catch(() => {
                  setIsLoading(false);
                });
              }
            }, 1000);
          }
        }
      }
    } catch (error) {
      console.error('Toggle play error:', error);
      setIsLoading(false);
    }
  };

  // Resume dialog functions
  const handleResumeVideo = () => {
    if (resumeData && videoRef.current) {
      videoRef.current.currentTime = resumeData.currentTime;
      setShowResumeDialog(false);
      setResumeData(null);
    }
  };

  const handleStartFromBeginning = () => {
    if (videoRef.current) {
      videoRef.current.currentTime = 0;
      setShowResumeDialog(false);
      setResumeData(null);
    }
  };

  const handleSeek = (e) => {
    const video = videoRef.current;
    const progressBar = e.currentTarget;
    const rect = progressBar.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const newTime = (clickX / rect.width) * duration;
    video.currentTime = newTime;
  };

  const toggleMute = () => {
    const video = videoRef.current;
    video.muted = !video.muted;
    setIsMuted(video.muted);
  };

  const handleVolumeChange = (e) => {
    const video = videoRef.current;
    const newVolume = parseFloat(e.target.value);
    video.volume = newVolume;
    setVolume(newVolume);
    setIsMuted(newVolume === 0);
  };

  const toggleFullscreen = () => {
    const container = videoRef.current.parentElement;
    const video = videoRef.current;
    
    // Detect mobile devices
    const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) || 
                    ('ontouchstart' in window) || 
                    (navigator.maxTouchPoints > 0);
    
    if (!isFullscreen) {
      // Try to enter fullscreen
      if (isMobile) {
        // For mobile devices, especially iOS Safari
        if (video.webkitEnterFullscreen) {
          // iOS Safari - use video element fullscreen (hides address bar)
          video.webkitEnterFullscreen();
        } else if (video.requestFullscreen) {
          // Android Chrome/Firefox
          video.requestFullscreen();
        } else if (container.webkitRequestFullscreen) {
          // Fallback for mobile Safari
          container.webkitRequestFullscreen();
        } else {
          // Fallback: simulate fullscreen with CSS
          setIsFullscreen(true);
          // Trigger viewport change to hide address bar
          window.scrollTo(0, 1);
          setTimeout(() => window.scrollTo(0, 0), 100);
        }
      } else {
        // Desktop fullscreen
        if (container.requestFullscreen) {
          container.requestFullscreen();
        } else if (container.webkitRequestFullscreen) {
          container.webkitRequestFullscreen();
        } else if (container.mozRequestFullScreen) {
          container.mozRequestFullScreen();
        } else if (container.msRequestFullscreen) {
          container.msRequestFullscreen();
        }
      }
      
      if (!isMobile || !video.webkitEnterFullscreen) {
        setIsFullscreen(true);
      }
    } else {
      // Try to exit fullscreen
      if (document.exitFullscreen) {
        document.exitFullscreen();
      } else if (document.webkitExitFullscreen) {
        document.webkitExitFullscreen();
      } else if (document.mozCancelFullScreen) {
        document.mozCancelFullScreen();
      } else if (document.msExitFullscreen) {
        document.msExitFullscreen();
      } else if (video.webkitExitFullscreen) {
        // iOS Safari
        video.webkitExitFullscreen();
      } else {
        // CSS fullscreen fallback
        setIsFullscreen(false);
      }
      
      if (!document.fullscreenElement && !document.webkitFullscreenElement) {
        setIsFullscreen(false);
      }
    }
  };

  const skip = (seconds) => {
    const video = videoRef.current;
    video.currentTime = Math.max(0, Math.min(duration, video.currentTime + seconds));
  };

  const changePlaybackRate = (rate) => {
    const video = videoRef.current;
    video.playbackRate = rate;
    setPlaybackRate(rate);
    setShowSettings(false);
  };

  // Double-tap handler for mobile devices
  const handleVideoTap = () => {
    const now = Date.now();
    const tapInterval = 300; // milliseconds
    
    if (now - lastTapTimeRef.current < tapInterval) {
      // Double-tap detected
      tapCountRef.current++;
      if (tapCountRef.current === 2) {
        // On mobile, double-tap toggles fullscreen
        if ('ontouchstart' in window || navigator.maxTouchPoints > 0) {
          toggleFullscreen();
        } else {
          // On desktop, double-click toggles fullscreen
          toggleFullscreen();
        }
        tapCountRef.current = 0;
      }
    } else {
      // Single tap
      tapCountRef.current = 1;
      setTimeout(() => {
        if (tapCountRef.current === 1) {
          // Single tap action - toggle play/pause
          togglePlay();
        }
        tapCountRef.current = 0;
      }, tapInterval);
    }
    
    lastTapTimeRef.current = now;
  };

  // Simple toggle function for torrent stats overlay
  const toggleTorrentStats = () => {
    console.log('Toggling torrent stats. Current state:', showTorrentStats);
    setShowTorrentStats(prev => !prev);
  };

  // Subtitle management functions
  const loadSubtitle = async (subtitleFile) => {
    if (!videoRef.current) return;
    
    try {
      // Remove existing subtitle tracks
      const video = videoRef.current;
      const existingTracks = video.querySelectorAll('track');
      existingTracks.forEach(track => track.remove());
      
      if (subtitleFile) {
        console.log('Loading subtitle:', subtitleFile);
        
        // Handle custom subtitles differently
        if (subtitleFile.type === 'custom') {
          // For custom subtitles, fetch the content and create a blob URL
          try {
            const response = await fetch(subtitleFile.url);
            if (response.ok) {
              const subtitleContent = await response.text();
              console.log('Subtitle content preview:', subtitleContent.substring(0, 200));
              console.log('Subtitle content length:', subtitleContent.length);
              
              // Check if content looks like a valid subtitle
              if (subtitleContent.trim().length === 0) {
                console.error('Subtitle content is empty');
                return;
              }
              
              // Convert SRT to VTT if needed
              let processedContent = subtitleContent;
              let contentType = 'text/plain';
              
              if (subtitleFile.filename.toLowerCase().endsWith('.srt')) {
                console.log('Converting SRT to VTT format');
                processedContent = convertSRTtoVTT(subtitleContent);
                contentType = 'text/vtt';
              }
              
              const blob = new Blob([processedContent], { type: contentType });
              const subtitleUrl = URL.createObjectURL(blob);
              console.log('Created blob URL:', subtitleUrl);
              
              const track = document.createElement('track');
              track.kind = 'subtitles';
              track.label = `${subtitleFile.language} (Custom)`;
              track.srclang = subtitleFile.language.toLowerCase().substring(0, 2);
              track.src = subtitleUrl;
              track.default = true;
              
              console.log('Track element created:', {
                kind: track.kind,
                label: track.label,
                srclang: track.srclang,
                src: track.src
              });
              
              video.appendChild(track);
              
              track.addEventListener('load', () => {
                console.log('Track load event fired');
                console.log('Video text tracks count:', video.textTracks.length);
                
                if (video.textTracks.length > 0) {
                  const textTrack = video.textTracks[0];
                  console.log('Text track details:', {
                    kind: textTrack.kind,
                    label: textTrack.label,
                    language: textTrack.language,
                    mode: textTrack.mode,
                    readyState: textTrack.readyState
                  });
                  
                  // Force subtitle to show
                  textTrack.mode = 'showing';
                  setSubtitlesEnabled(true);
                  
                  console.log('Custom subtitle loaded and enabled');
                }
              });
              
              track.addEventListener('error', (e) => {
                console.error('Error loading custom subtitle:', e);
                console.error('Track error details:', {
                  error: e,
                  src: track.src,
                  kind: track.kind,
                  label: track.label,
                  srclang: track.srclang
                });
              });
              
              // Add additional event listeners for debugging
              track.addEventListener('loadstart', () => {
                console.log('Track loadstart event fired');
              });
              
              track.addEventListener('canplay', () => {
                console.log('Track canplay event fired');
              });
            } else {
              console.error('Failed to fetch custom subtitle:', response.status);
            }
          } catch (error) {
            console.error('Error fetching custom subtitle:', error);
          }
        } else {
          // For torrent subtitles, use direct URL
          const track = document.createElement('track');
          track.kind = 'subtitles';
          track.label = subtitleFile.language;
          track.srclang = subtitleFile.language.toLowerCase().substring(0, 2);
          track.src = subtitleFile.url;
          track.default = true;
          
          video.appendChild(track);
          
          track.addEventListener('load', () => {
            if (video.textTracks.length > 0) {
              video.textTracks[0].mode = subtitlesEnabled ? 'showing' : 'hidden';
            }
          });
        }
        
        setCurrentSubtitle(subtitleFile);
      } else {
        setCurrentSubtitle(null);
      }
      
      setShowSubtitleMenu(false);
    } catch (error) {
      console.error('Error loading subtitle:', error);
    }
  };

  const toggleSubtitles = () => {
    const video = videoRef.current;
    if (video && video.textTracks.length > 0) {
      const newEnabled = !subtitlesEnabled;
      const textTrack = video.textTracks[0];
      
      console.log('Toggling subtitles:', {
        currentMode: textTrack.mode,
        newEnabled,
        trackLabel: textTrack.label,
        trackLanguage: textTrack.language
      });
      
      textTrack.mode = newEnabled ? 'showing' : 'hidden';
      setSubtitlesEnabled(newEnabled);
      
      console.log('Subtitles toggled to:', textTrack.mode);
    } else {
      console.log('No text tracks available for toggling');
    }
  };

  const formatTime = (time) => {
    const minutes = Math.floor(time / 60);
    const seconds = Math.floor(time % 60);
    return `${minutes}:${seconds.toString().padStart(2, '0')}`;
  };

  const showControlsTemporarily = () => {
    setShowControls(true);
    clearTimeout(controlsTimeoutRef.current);
    controlsTimeoutRef.current = setTimeout(() => {
      if (isPlaying) setShowControls(false);
    }, 3000);
  };

  return (
    <div 
      className={`video-player-container ${isFullscreen ? 'fullscreen' : ''} ${isFullscreen && /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) ? 'mobile-fullscreen' : ''}`}
      onMouseMove={showControlsTemporarily}
      onMouseLeave={() => isPlaying && setShowControls(false)}
    >
      {/* Close Button - always visible on the right */}
      {onClose && (
        <button 
          className="video-close-button"
          onClick={onClose}
          title="Close video"
        >
          <X size={24} />
        </button>
      )}
      
      <video
        ref={videoRef}
        src={src}
        className="video-element"
        onClick={handleVideoTap}
        onDoubleClick={toggleFullscreen}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        playsInline={false}
        webkit-playsinline="false"
        controls={false}
        preload="none"
        crossOrigin="anonymous"
        muted={false}
        autoPlay={false}
        poster=""
      />
      
      {isLoading && (
        <div className="video-loading">
          <Loader2 className="loading-spinner" />
          <span>Buffering...</span>
        </div>
      )}

      {/* Enhanced Torrent Stats Overlay */}
      {showTorrentStats && torrentHash && (
        <div className="torrent-stats-overlay">
          <div className="stats-header">
            <div className="network-status">
              {networkStatus === 'connected' ? (
                <Wifi className="status-icon connected" size={16} />
              ) : networkStatus === 'seeking' ? (
                <Activity className="status-icon seeking" size={16} />
              ) : (
                <WifiOff className="status-icon disconnected" size={16} />
              )}
              <span className={`status-text ${networkStatus}`}>
                {networkStatus === 'connected' ? 'Connected' : 
                 networkStatus === 'seeking' ? 'Seeking Peers' : 'Disconnected'}
              </span>
            </div>
            {/* Only overlay minimize button */}
            <button 
              className="stats-minimize"
              onClick={() => {
                console.log('Minimize overlay clicked');
                setShowTorrentStats(false);
              }}
              title="Hide Stats Overlay"
            >
              <Minimize2 size={14} />
            </button>
          </div>
          
          <div className="stats-grid">
            <div className="stat-item">
              <Users size={14} />
              <span className="stat-label">Peers</span>
              <span className="stat-value">{torrentStats.peers}</span>
            </div>
            
            <div className="stat-item">
              <TrendingDown size={14} />
              <span className="stat-label">Download</span>
              <span className="stat-value">
                {(torrentStats.downloadSpeed / 1024 / 1024).toFixed(1)} MB/s
              </span>
            </div>
            
            <div className="stat-item">
              <TrendingUp size={14} />
              <span className="stat-label">Upload</span>
              <span className="stat-value">
                {(torrentStats.uploadSpeed / 1024 / 1024).toFixed(1)} MB/s
              </span>
            </div>
            
            <div className="stat-item">
              <Download size={14} />
              <span className="stat-label">Progress</span>
              <span className="stat-value">{torrentStats.progress.toFixed(1)}%</span>
            </div>
          </div>
          
          {/* Buffer Health Indicator */}
          <div className="buffer-health">
            <div className="buffer-label">Buffer Health</div>
            <div className="buffer-bar">
              <div 
                className={`buffer-fill ${bufferHealth > 70 ? 'good' : bufferHealth > 30 ? 'medium' : 'poor'}`}
                style={{ width: `${Math.min(100, bufferHealth)}%` }}
              />
            </div>
            <span className="buffer-percentage">{Math.round(bufferHealth)}%</span>
          </div>
        </div>
      )}

      {/* Stats Toggle Button (when hidden) */}
      {!showTorrentStats && torrentHash && (
        <button 
          className="stats-show-button"
          onClick={toggleTorrentStats}
          title="Show torrent stats"
        >
          <Activity size={16} />
        </button>
      )}

      <div className={`video-controls ${showControls ? 'visible' : 'hidden'}`}>
        <div className="controls-background" />
        
        {/* Enhanced Progress Bar with Multiple Buffer Ranges */}
        <div className="progress-container" onClick={handleSeek}>
          <div className="progress-bar">
            {/* Show all buffered ranges */}
            {videoRef.current && videoRef.current.buffered.length > 0 && (
              Array.from({ length: videoRef.current.buffered.length }, (_, i) => {
                const start = (videoRef.current.buffered.start(i) / duration) * 100;
                const end = (videoRef.current.buffered.end(i) / duration) * 100;
                return (
                  <div
                    key={i}
                    className="progress-buffered-range"
                    style={{
                      left: `${start}%`,
                      width: `${end - start}%`
                    }}
                  />
                );
              })
            )}
            
            {/* Overall buffer indicator */}
            <div 
              className="progress-buffered" 
              style={{ width: `${buffered}%` }}
            />
            
            {/* Played progress */}
            <div 
              className="progress-played" 
              style={{ width: `${(currentTime / duration) * 100}%` }}
            />
            
            {/* Current position thumb */}
            <div 
              className="progress-thumb"
              style={{ left: `${(currentTime / duration) * 100}%` }}
            />
            
            {/* Torrent download progress overlay */}
            {torrentStats.progress > 0 && (
              <div 
                className="progress-torrent"
                style={{ width: `${torrentStats.progress}%` }}
                title={`Torrent downloaded: ${torrentStats.progress.toFixed(1)}%`}
              />
            )}
          </div>
          
          {/* Progress time tooltip with enhanced buffer info */}
          <div className="progress-tooltip">
            {formatTime(currentTime)} / {formatTime(duration)}
            {torrentStats.progress > 0 && (
              <span className="torrent-progress-text">
                • Torrent: {torrentStats.progress.toFixed(1)}%
              </span>
            )}
            {bufferVisualization.percentage > 0 && (
              <span className="buffer-status">
                • Buffer: {bufferVisualization.percentage}% 
                {bufferVisualization.ahead > 0 && ` (${Math.round(bufferVisualization.ahead)}s ahead)`}
              </span>
            )}
          </div>
        </div>

        {/* Enhanced Buffer Status Overlay */}
        {(isLoading || (!isPlaying && bufferHealth < 100)) && (
          <div className={`buffer-status-overlay ${(isLoading || (!isPlaying && bufferHealth < 100)) ? 'visible' : ''}`}>
            <div className="buffer-status-title">Video Buffer</div>
            <div className="buffer-status-content">
              <div className="buffer-info-row">
                <span className="buffer-info-label">Buffer Level:</span>
                <span className="buffer-info-value">{Math.round(bufferHealth)}%</span>
              </div>
              {bufferVisualization.ahead > 0 && (
                <div className="buffer-info-row">
                  <span className="buffer-info-label">Ready Time:</span>
                  <span className="buffer-info-value">{Math.round(bufferVisualization.ahead)}s</span>
                </div>
              )}
              <div className="buffer-health-display">
                <div className="buffer-health-label">Buffer Health</div>
                <div className="buffer-health-bar">
                  <div 
                    className={`buffer-health-fill ${bufferHealth > 70 ? 'good' : bufferHealth > 30 ? 'medium' : 'poor'}`}
                    style={{ width: `${Math.max(bufferHealth, 5)}%` }}
                  />
                </div>
                <div className={`buffer-health-text ${bufferHealth > 70 ? 'good' : bufferHealth > 30 ? 'medium' : 'poor'}`}>
                  {bufferHealth > 70 ? 'Excellent' : bufferHealth > 30 ? 'Good' : 'Poor'}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Main Controls */}
        <div className="controls-main">
          <div className="controls-left">
            <button onClick={togglePlay} className="control-button play-button">
              {isPlaying ? <Pause size={24} /> : <Play size={24} />}
            </button>
            
            <button onClick={() => skip(-10)} className="control-button">
              <SkipBack size={20} />
            </button>
            
            <button onClick={() => skip(10)} className="control-button">
              <SkipForward size={20} />
            </button>

            <div className="volume-control">
              <button onClick={toggleMute} className="control-button">
                {isMuted || volume === 0 ? <VolumeX size={20} /> : <Volume2 size={20} />}
              </button>
              <input
                type="range"
                min="0"
                max="1"
                step="0.1"
                value={volume}
                onChange={handleVolumeChange}
                className="volume-slider"
              />
            </div>

            <div className="time-display">
              {formatTime(currentTime)} / {formatTime(duration)}
            </div>
          </div>

          <div className="controls-center">
            <div className="video-title">{title}</div>
          </div>

          <div className="controls-right">
            {/* Subtitle Menu */}
            <div className="subtitle-menu">
              <button 
                onClick={() => setShowSubtitleMenu(!showSubtitleMenu)} 
                className={`control-button ${currentSubtitle ? 'active' : ''}`}
                title="Subtitles"
              >
                <Subtitles size={20} />
              </button>
              
              {showSubtitleMenu && (
                <div className="subtitle-dropdown">
                  <div className="subtitle-section">
                    <span>Torrent Subtitles</span>
                    
                    {/* None option */}
                    <button
                      onClick={() => loadSubtitle(null)}
                      className={`subtitle-option ${!currentSubtitle ? 'active' : ''}`}
                    >
                      <Languages size={16} />
                      Off
                    </button>
                    
                    {/* Available subtitle tracks from torrent */}
                    {availableSubtitles.map((subtitle, index) => (
                      <button
                        key={index}
                        onClick={() => loadSubtitle(subtitle)}
                        className={`subtitle-option ${currentSubtitle?.index === subtitle.index ? 'active' : ''}`}
                      >
                        <Languages size={16} />
                        {subtitle.language}
                      </button>
                    ))}
                    
                    {/* No local subtitles available */}
                    {availableSubtitles.length === 0 && (
                      <div className="no-subtitles">
                        No torrent subtitles available
                      </div>
                    )}
                  </div>

                  {/* Custom Subtitles Section */}
                  <div className="subtitle-section">
                    <span>Custom Subtitles</span>
                    
                    {/* Upload button */}
                    <button
                      onClick={() => setShowUploadDialog(true)}
                      className="subtitle-option upload-option"
                    >
                      <Download size={16} />
                      Upload Subtitle
                    </button>
                    
                    {/* Custom subtitle tracks */}
                    {customSubtitles.map((subtitle, index) => (
                      <button
                        key={`custom-${index}`}
                        onClick={() => loadSubtitle(subtitle)}
                        className={`subtitle-option ${currentSubtitle?.filename === subtitle.filename ? 'active' : ''}`}
                      >
                        <Languages size={16} />
                        {subtitle.language} (Custom)
                      </button>
                    ))}
                    
                    {/* No custom subtitles available */}
                    {customSubtitles.length === 0 && (
                      <div className="no-subtitles">
                        No custom subtitles uploaded
                      </div>
                    )}
                  </div>

                  {/* Online Subtitle Search */}
                  <div className="subtitle-section">
                    <span>Online Search</span>
                    
                    {/* Search button */}
                    <button
                      onClick={() => searchOnlineSubtitles(title)}
                      className="subtitle-option search-option"
                      disabled={isSearchingOnline}
                    >
                      {isSearchingOnline ? (
                        <Loader2 size={16} className="spinning" />
                      ) : (
                        <Search size={16} />
                      )}
                      {isSearchingOnline ? 'Searching...' : 'Search Online'}
                    </button>
                    
                    {/* Online subtitle results */}
                    {onlineSubtitles.map((subtitle, index) => (
                      <button
                        key={`online-${index}`}
                        onClick={() => loadOnlineSubtitle(subtitle)}
                        className={`subtitle-option ${currentSubtitle?.url === subtitle.url ? 'active' : ''}`}
                      >
                        <Globe size={16} />
                        {subtitle.language} ({subtitle.source})
                      </button>
                    ))}
                    
                    {/* No online results message */}
                    {!isSearchingOnline && onlineSubtitles.length === 0 && availableSubtitles.length === 0 && (
                      <div className="no-subtitles">
                        Click "Search Online" to find subtitles
                      </div>
                    )}
                  </div>
                  
                  {/* Subtitle toggle when track is loaded */}
                  {currentSubtitle && (
                    <div className="subtitle-section">
                      <span>Display</span>
                      <button
                        onClick={toggleSubtitles}
                        className={`subtitle-option ${subtitlesEnabled ? 'active' : ''}`}
                      >
                        <Subtitles size={16} />
                        {subtitlesEnabled ? 'Hide' : 'Show'} Subtitles
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="settings-menu">
              <button 
                onClick={() => setShowSettings(!showSettings)} 
                className="control-button"
              >
                <Settings size={20} />
              </button>
              
              {showSettings && (
                <div className="settings-dropdown">
                  <div className="settings-section">
                    <span>Playback Speed</span>
                    {[0.5, 0.75, 1, 1.25, 1.5, 2].map(rate => (
                      <button
                        key={rate}
                        onClick={() => changePlaybackRate(rate)}
                        className={`settings-option ${playbackRate === rate ? 'active' : ''}`}
                      >
                        {rate}x
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <a 
              href={src} 
              download 
              className="control-button download-button"
              title="Download video"
            >
              <Download size={20} />
            </a>

            <button 
              onClick={toggleFullscreen} 
              className="control-button fullscreen-button"
              title="Fullscreen (or double-tap video)"
            >
              {isFullscreen ? <Minimize2 size={20} /> : <Maximize size={20} />}
            </button>
          </div>
        </div>
      </div>

      {/* Resume Dialog */}
      {showResumeDialog && resumeData && (
        <div className="resume-dialog-overlay">
          <div className="resume-dialog">
            <h3>Resume Video</h3>
            <p>Do you want to continue from where you left off?</p>
            <div className="resume-info">
              <div className="resume-time">
                Last watched: {progressService.formatTime(resumeData.currentTime)}
              </div>
              <div className="resume-date">
                {progressService.formatRelativeTime(resumeData.lastWatched)}
              </div>
            </div>
            <div className="resume-actions">
              <button 
                onClick={handleStartFromBeginning}
                className="resume-button secondary"
              >
                Start from Beginning
              </button>
              <button 
                onClick={handleResumeVideo}
                className="resume-button primary"
              >
                Resume at {progressService.formatTime(resumeData.currentTime)}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Subtitle Upload Dialog */}
      {showUploadDialog && (
        <div className="upload-dialog-overlay">
          <div className="upload-dialog">
            <div className="upload-dialog-header">
              <h3>Upload Custom Subtitle</h3>
              <button 
                onClick={() => setShowUploadDialog(false)}
                className="close-button"
              >
                <X size={20} />
              </button>
            </div>
            
            <div className="upload-dialog-content">
              <SubtitleUploadForm 
                onUpload={uploadCustomSubtitle}
                uploading={uploadingSubtitle}
                onCancel={() => setShowUploadDialog(false)}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default VideoPlayer;
