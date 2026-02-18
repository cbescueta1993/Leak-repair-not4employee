import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import ApiService from './ApiService';
import StorageManager from './StorageManager';
import AuthService from './AuthService';

/**
 * DownloadManager - Handles automatic MO downloads and sync
 * Auto-downloads new MO's when online, manages queue, and provides status monitoring
 */

class DownloadManager {
  constructor() {
    this.downloadQueue = [];
    this.activeDownloads = new Map(); // Map<refNo, downloadInfo>
    this.listeners = new Set(); // UI update listeners
    this.isOnline = true;
    this.isSyncing = false;
    this.syncInterval = null;
    this.networkUnsubscribe = null;

    // Initialize
    this.initialize();
  }

  /**
   * Initialize the download manager
   */
  async initialize() {
    console.log('🚀 Initializing DownloadManager...');

    // Setup network listener
    await this.setupNetworkListener();

    // Load persisted queue
    this.downloadQueue = await StorageManager.getDownloadQueue();

    // Setup auto-sync
    await this.setupAutoSync();

    console.log('✅ DownloadManager initialized');
  }

  /**
   * Setup network state listener
   */
  async setupNetworkListener() {
    try {
      // Get initial state
      const state = await NetInfo.fetch();
      this.isOnline = state.isConnected && state.isInternetReachable;

      console.log('📡 Network status:', this.isOnline ? 'ONLINE' : 'OFFLINE');

      // Subscribe to network changes
      this.networkUnsubscribe = NetInfo.addEventListener(state => {
        const wasOnline = this.isOnline;
        this.isOnline = state.isConnected && state.isInternetReachable;

        console.log('📡 Network changed:', this.isOnline ? 'ONLINE' : 'OFFLINE');

        // When coming back online, resume downloads and sync
        if (!wasOnline && this.isOnline) {
          console.log('🔄 Connection restored - resuming operations...');
          this.notifyListeners({ type: 'connection_restored' });
          this.resumeDownloads();
          this.checkForNewMOs();
        } else if (wasOnline && !this.isOnline) {
          console.log('⚠️ Connection lost - pausing downloads...');
          this.notifyListeners({ type: 'connection_lost' });
        }
      });
    } catch (error) {
      console.error('❌ Error setting up network listener:', error);
    }
  }

  /**
   * Setup automatic sync interval
   */
  async setupAutoSync() {
    const settings = await StorageManager.getSettings();
    const intervalMinutes = settings.syncInterval || 15;

    // Clear existing interval
    if (this.syncInterval) {
      clearInterval(this.syncInterval);
    }

    // Setup new interval
    this.syncInterval = setInterval(() => {
      if (this.isOnline && !this.isSyncing) {
        console.log('⏰ Auto-sync triggered');
        this.checkForNewMOs();
      }
    }, intervalMinutes * 60 * 1000);

    console.log(`⏰ Auto-sync enabled (every ${intervalMinutes} minutes)`);
  }

  /**
   * Check for new MO's from server and auto-download
   * This is the main entry point for automatic downloads
   */
  async checkForNewMOs() {
    if (!this.isOnline || this.isSyncing) {
      console.log('⏭️ Skipping sync - offline or already syncing');
      return { success: false, reason: 'offline or busy' };
    }

    // Check authentication before attempting sync
    const isAuthenticated = await AuthService.isAuthenticated();
    if (!isAuthenticated) {
      console.log('⏭️ Skipping sync - user not authenticated');
      return { success: false, reason: 'not authenticated' };
    }

    try {
      this.isSyncing = true;
      console.log('🔍 Checking for new MO\'s...');

      this.notifyListeners({
        type: 'sync_start',
        message: 'Checking for new MO\'s...'
      });

      // Fetch assigned dispatch list from API
      const result = await ApiService.getAssignedDispatch();

      if (!result.success) {
        console.error('❌ Failed to fetch MO list:', result.error);
        this.notifyListeners({
          type: 'sync_error',
          error: result.error
        });
        return { success: false, error: result.error };
      }

      const serverMOs = result.data || [];
      console.log(`📋 Found ${serverMOs.length} MO's on server`);

      // Save available MO's metadata
      await StorageManager.saveAvailableMOs(serverMOs);
      await StorageManager.updateLastSync();

      // Get currently downloaded MO's
      const downloadedMOs = await StorageManager.getAllMOs();
      const downloadedRefNos = new Set(downloadedMOs.map(mo => mo.refNo));

      // Find new MO's (not yet downloaded)
      // Only queue MOs with dispatchStat == 2 (Dispatched) for mobile download
      const newMOs = serverMOs.filter(mo => {
        const dispatch = mo.DispatchStat || mo.dispatchStat || (mo.originalData && (mo.originalData.DispatchStat || mo.originalData.dispatchStat)) || 0;
        const isDispatched = Number(dispatch) === 2;
        return isDispatched && !downloadedRefNos.has(mo.refNo);
      });

      console.log(`📥 Found ${newMOs.length} new MO's to download`);

      if (newMOs.length > 0) {
        // Notify UI about new MO's
        this.notifyListeners({
          type: 'new_mos_found',
          count: newMOs.length,
          mos: newMOs
        });

        // AUTO-DOWNLOAD: Add all new MO's to download queue
        for (const mo of newMOs) {
          await this.queueDownload(mo.refNo, mo);
        }

        // Start downloading automatically
        await this.processQueue();
      } else {
        console.log('✅ All MO\'s already downloaded');
        this.notifyListeners({
          type: 'sync_complete',
          message: 'All MO\'s up to date',
          newCount: 0
        });
      }

      await StorageManager.updateLastSync();
      return { success: true, newMOs: newMOs.length, total: serverMOs.length };

    } catch (error) {
      console.error('❌ Error checking for new MO\'s:', error);
      this.notifyListeners({
        type: 'sync_error',
        error: error.message
      });
      return { success: false, error: error.message };
    } finally {
      this.isSyncing = false;
    }
  }

  /**
   * Add MO to download queue
   */
  async queueDownload(refNo, moMetadata = null) {
    try {
      // Check if already in queue
      const existingIndex = this.downloadQueue.findIndex(item => item.refNo === refNo);
      if (existingIndex >= 0) {
        console.log('⏭️ MO already in queue:', refNo);
        return false;
      }

      // Check if already downloaded
      const existing = await StorageManager.getMO(refNo);
      if (existing) {
        console.log('⏭️ MO already downloaded:', refNo);
        return false;
      }

      const queueItem = {
        refNo,
        queuedAt: new Date().toISOString(),
        status: 'pending',
        retryCount: 0,
        metadata: moMetadata,
        progress: 0
      };

      this.downloadQueue.push(queueItem);
      await StorageManager.saveDownloadQueue(this.downloadQueue);

      console.log('📥 Added to download queue:', refNo);

      this.notifyListeners({
        type: 'queue_updated',
        queue: this.downloadQueue
      });

      return true;
    } catch (error) {
      console.error('❌ Error queuing download:', error);
      return false;
    }
  }

  /**
   * Process download queue (download all pending items)
   */
  async processQueue() {
    if (!this.isOnline) {
      console.log('⚠️ Offline - queue processing paused');
      return;
    }

    const settings = await StorageManager.getSettings();
    const maxConcurrent = settings.maxConcurrentDownloads || 3;

    // Filter pending items
    const pendingItems = this.downloadQueue.filter(item => item.status === 'pending');

    if (pendingItems.length === 0) {
      console.log('✅ Download queue empty');
      this.notifyListeners({ type: 'queue_complete' });
      return;
    }

    console.log(`🔄 Processing queue: ${pendingItems.length} items, max concurrent: ${maxConcurrent}`);

    // Process downloads with concurrency limit
    const downloadPromises = [];
    for (let i = 0; i < Math.min(pendingItems.length, maxConcurrent); i++) {
      const item = pendingItems[i];
      downloadPromises.push(this.downloadMO(item.refNo));
    }

    await Promise.all(downloadPromises);

    // Process remaining items recursively
    if (this.downloadQueue.some(item => item.status === 'pending')) {
      await this.processQueue();
    }
  }

  /**
   * Download a single MO with full data and images
   */
  async downloadMO(refNo) {
    if (!this.isOnline) {
      console.log('⚠️ Offline - cannot download:', refNo);
      return { success: false, error: 'No internet connection' };
    }

    // Check if already downloading
    if (this.activeDownloads.has(refNo)) {
      console.log('⏭️ Already downloading:', refNo);
      return { success: false, error: 'Already downloading' };
    }

    const startTime = Date.now();
    let downloadInfo = null;

    try {
      console.log('📥 Starting download:', refNo);

      // Update queue status
      const queueIndex = this.downloadQueue.findIndex(item => item.refNo === refNo);
      if (queueIndex >= 0) {
        this.downloadQueue[queueIndex].status = 'downloading';
        await StorageManager.saveDownloadQueue(this.downloadQueue);
      }

      // Create download info
      downloadInfo = {
        refNo,
        startTime,
        progress: 0,
        status: 'downloading'
      };
      this.activeDownloads.set(refNo, downloadInfo);

      this.notifyListeners({
        type: 'download_started',
        refNo,
        downloadInfo
      });

      // Get MO metadata from queue or fetch from API
      let moData = null;
      const queueItem = this.downloadQueue.find(item => item.refNo === refNo);

      if (queueItem && queueItem.metadata) {
        moData = queueItem.metadata;
        console.log('📋 Using metadata from queue');
      } else {
        // Fetch from API if metadata not in queue
        const result = await ApiService.getAssignedDispatch();
        if (result.success) {
          moData = result.data.find(mo => mo.refNo === refNo);
        }
      }

      if (!moData) {
        throw new Error('MO data not found');
      }

      // Update progress: 30%
      downloadInfo.progress = 30;
      this.notifyListeners({
        type: 'download_progress',
        refNo,
        progress: 30
      });

      // Download images if they exist (URLs to base64 or leave as URLs)
      const imageFields = ['leakImage1', 'leakImage2', 'landmarkImage'];
      for (const field of imageFields) {
        if (moData[field]) {
          // For now, keep image URLs as-is
          // In production, you might want to download and convert to base64
          console.log(`📷 Image URL preserved: ${field}`);
        }
      }

      // Update progress: 70%
      downloadInfo.progress = 70;
      this.notifyListeners({
        type: 'download_progress',
        refNo,
        progress: 70
      });

      // Helper function to map leak type ID to label
      const getLeakTypeLabel = (leakTypeId) => {
        const leakTypes = {
          37: 'Unidentified',
          38: 'Serviceline',
          39: 'Mainline',
          40: 'Others'
        };
        return leakTypes[leakTypeId] || `Unknown Type (${leakTypeId})`;
      };

      // Transform data to match app format
      const transformedData = {
        refNo: moData.refNo,
        complainantName: moData.reporterName || 'N/A',
        location: moData.reportedLocation || 'N/A',
        moType: getLeakTypeLabel(moData.leakTypeId),
        dateReported: moData.dateDispatched ? new Date(moData.dateDispatched).toLocaleString() : 'N/A',
        status: 'investigation',
        borderColor: '#3b82f6',
        referenceMeter: moData.referenceMeter || 'N/A',
        geometry: moData.geometry || { latitude: moData.latitude, longitude: moData.longitude },
        leakImage1: moData.leakImage1,
        leakImage2: moData.leakImage2,
        landmarkImage: moData.landmarkImage,
        originalData: moData
      };

      // Save to local storage
      const saveSuccess = await StorageManager.saveMO(transformedData);

      if (!saveSuccess) {
        throw new Error('Failed to save MO to storage');
      }

      // Update progress: 100%
      downloadInfo.progress = 100;
      downloadInfo.status = 'completed';

      const duration = Date.now() - startTime;
      const size = JSON.stringify(transformedData).length;

      console.log(`✅ Download complete: ${refNo} (${duration}ms, ${Math.round(size / 1024)}KB)`);

      // Remove from queue
      this.downloadQueue = this.downloadQueue.filter(item => item.refNo !== refNo);
      await StorageManager.saveDownloadQueue(this.downloadQueue);

      // Add to history
      await StorageManager.addDownloadHistory({
        refNo,
        status: 'success',
        size,
        duration
      });

      this.notifyListeners({
        type: 'download_complete',
        refNo,
        duration,
        size
      });

      return { success: true, data: transformedData };

    } catch (error) {
      console.error(`❌ Download failed: ${refNo}`, error);

      const duration = Date.now() - startTime;

      // Update queue with failure
      const queueIndex = this.downloadQueue.findIndex(item => item.refNo === refNo);
      if (queueIndex >= 0) {
        this.downloadQueue[queueIndex].status = 'failed';
        this.downloadQueue[queueIndex].error = error.message;
        this.downloadQueue[queueIndex].retryCount += 1;
        await StorageManager.saveDownloadQueue(this.downloadQueue);
      }

      // Add to history
      await StorageManager.addDownloadHistory({
        refNo,
        status: 'failed',
        duration,
        error: error.message
      });

      this.notifyListeners({
        type: 'download_failed',
        refNo,
        error: error.message
      });

      return { success: false, error: error.message };

    } finally {
      // Remove from active downloads
      this.activeDownloads.delete(refNo);

      if (downloadInfo) {
        downloadInfo.status = 'idle';
      }
    }
  }

  /**
   * Resume paused downloads (when connection restored)
   */
  async resumeDownloads() {
    console.log('🔄 Resuming downloads...');

    // Reset failed items to pending for retry
    const settings = await StorageManager.getSettings();
    if (settings.autoRetryFailed) {
      this.downloadQueue.forEach(item => {
        if (item.status === 'failed' && item.retryCount < 3) {
          item.status = 'pending';
        }
      });
      await StorageManager.saveDownloadQueue(this.downloadQueue);
    }

    // Process queue
    await this.processQueue();
  }

  /**
   * Retry a failed download
   */
  async retryDownload(refNo) {
    const queueIndex = this.downloadQueue.findIndex(item => item.refNo === refNo);

    if (queueIndex >= 0) {
      this.downloadQueue[queueIndex].status = 'pending';
      this.downloadQueue[queueIndex].retryCount += 1;
      await StorageManager.saveDownloadQueue(this.downloadQueue);

      console.log(`🔄 Retrying download: ${refNo} (attempt ${this.downloadQueue[queueIndex].retryCount})`);

      await this.downloadMO(refNo);
    }
  }

  /**
   * Get download statistics
   */
  async getDownloadStatistics() {
    const [downloadedMOs, queue, history, storageStats] = await Promise.all([
      StorageManager.getAllMOs(),
      StorageManager.getDownloadQueue(),
      StorageManager.getDownloadHistory(100),
      StorageManager.getStorageStats()
    ]);

    const pending = queue.filter(item => item.status === 'pending').length;
    const downloading = this.activeDownloads.size;
    const failed = queue.filter(item => item.status === 'failed').length;

    const successToday = history.filter(h => {
      const today = new Date().toDateString();
      return h.status === 'success' && new Date(h.timestamp).toDateString() === today;
    }).length;

    return {
      total: downloadedMOs.length,
      pending,
      downloading,
      failed,
      successToday,
      storageUsed: storageStats.totalSize,
      lastSync: await StorageManager.getLastSync()
    };
  }

  /**
   * Subscribe to download events
   */
  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Notify all listeners
   */
  notifyListeners(event) {
    this.listeners.forEach(listener => {
      try {
        listener(event);
      } catch (error) {
        console.error('❌ Error notifying listener:', error);
      }
    });
  }

  /**
   * Cleanup
   */
  cleanup() {
    if (this.syncInterval) {
      clearInterval(this.syncInterval);
    }
    if (this.networkUnsubscribe) {
      this.networkUnsubscribe();
    }
    this.listeners.clear();
    this.activeDownloads.clear();
  }
}

// Export singleton instance
export default new DownloadManager();
