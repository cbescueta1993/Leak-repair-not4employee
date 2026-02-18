import AsyncStorage from '@react-native-async-storage/async-storage';
import SecureDataService from './SecureDataService';

/**
 * StorageManager - Handles all local data persistence
 * Manages downloaded MO's, download queue, history, and settings
 */

// Storage Keys
export const STORAGE_KEYS = {
  DOWNLOADED_MOS: '@downloaded_mos',           // Downloaded MO data
  DOWNLOAD_QUEUE: '@download_queue',           // Pending downloads
  DOWNLOAD_HISTORY: '@download_history',       // Download records
  LAST_SYNC: '@last_sync_timestamp',           // Last server check
  AVAILABLE_MOS: '@available_mos_metadata',    // Server MO list (metadata only)
  DOWNLOAD_SETTINGS: '@download_settings',     // User preferences
  STORAGE_STATS: '@storage_stats'              // Storage usage tracking
};

class StorageManager {
  constructor() {
    this.cache = new Map(); // In-memory cache for frequently accessed data
  }

  /**
   * Helper function to map leak type ID to label
   * @param {number|string} leakTypeId - The leak type ID
   * @returns {string} - The leak type label
   */
  getLeakTypeLabel(leakTypeId) {
    const leakTypes = {
      37: 'Unidentified',
      38: 'Serviceline',
      39: 'Mainline',
      40: 'Others'
    };
    return leakTypes[leakTypeId] || `Unknown Type (${leakTypeId})`;
  }

  /**
   * Migrate old MO data format to new format with proper leak type labels
   * @returns {Promise<boolean>}
   */
  async migrateLeakTypeLabels() {
    try {
      console.log('🔄 Migrating MO data to new leak type label format...');
      
      const downloadedMOs = await this.getAllMOs();
      let migrationCount = 0;
      
      for (const mo of downloadedMOs) {
        // Check if moType is in old format (contains "Leak Type ID:")
        if (mo.data && mo.data.moType && mo.data.moType.includes('Leak Type ID:')) {
          // Extract the ID from the old format
          const match = mo.data.moType.match(/Leak Type ID:\s*(\d+)/);
          if (match && match[1]) {
            const leakTypeId = parseInt(match[1]);
            const newLabel = this.getLeakTypeLabel(leakTypeId);
            
            console.log(`  Migrating ${mo.refNo}: "${mo.data.moType}" → "${newLabel}"`);
            
            // Update the moType with the new label
            mo.data.moType = newLabel;
            mo.lastModified = new Date().toISOString();
            mo.version = 2; // Mark as migrated
            
            migrationCount++;
          }
        }
      }
      
      if (migrationCount > 0) {
        // Save the updated data
        await SecureDataService.setEncryptedItem(STORAGE_KEYS.DOWNLOADED_MOS, downloadedMOs);
        
        // Clear cache to force reload
        this.cache.clear();
        
        console.log(`✅ Migration complete: ${migrationCount} MO(s) updated`);
      } else {
        console.log('ℹ️ No migration needed - all MOs already in correct format');
      }
      
      return true;
    } catch (error) {
      console.error('❌ Error during migration:', error);
      return false;
    }
  }

  /**
   * Save a downloaded MO to local storage
   * @param {Object} moData - Complete MO data including images
   * @returns {Promise<boolean>}
   */
  async saveMO(moData) {
    try {
      console.log('💾 Saving MO to local storage:', moData.refNo);
      
      const downloadedMOs = await this.getAllMOs();
      
      // Create or update MO entry
      const moEntry = {
        refNo: moData.refNo,
        downloadedAt: new Date().toISOString(),
        lastModified: new Date().toISOString(),
        status: 'downloaded',
        data: moData,
        version: 1 // For future migration support
      };
      
      // Add or update in array
      const existingIndex = downloadedMOs.findIndex(mo => mo.refNo === moData.refNo);
      if (existingIndex >= 0) {
        downloadedMOs[existingIndex] = moEntry;
        console.log('📝 Updated existing MO:', moData.refNo);
      } else {
        downloadedMOs.push(moEntry);
        console.log('✅ Added new MO:', moData.refNo);
      }
      
      await SecureDataService.setEncryptedItem(STORAGE_KEYS.DOWNLOADED_MOS, downloadedMOs);
      
      // Update cache
      this.cache.set(`mo_${moData.refNo}`, moEntry);
      
      // Update storage stats
      await this.updateStorageStats();
      
      return true;
    } catch (error) {
      console.error('❌ Error saving MO:', error);
      return false;
    }
  }

  /**
   * Get a specific downloaded MO
   * @param {string} refNo - Reference number
   * @returns {Promise<Object|null>}
   */
  async getMO(refNo) {
    try {
      // Check cache first
      const cacheKey = `mo_${refNo}`;
      if (this.cache.has(cacheKey)) {
        console.log('⚡ Retrieved MO from cache:', refNo);
        return this.cache.get(cacheKey);
      }
      
      const downloadedMOs = await this.getAllMOs();
      const mo = downloadedMOs.find(mo => mo.refNo === refNo);
      
      if (mo) {
        this.cache.set(cacheKey, mo);
      }
      
      return mo || null;
    } catch (error) {
      console.error('❌ Error getting MO:', error);
      return null;
    }
  }

  /**
   * Get all downloaded MO's
   * @returns {Promise<Array>}
   */
  async getAllMOs() {
    try {
      const data = await SecureDataService.getDecryptedItem(STORAGE_KEYS.DOWNLOADED_MOS);
      return data || [];
    } catch (error) {
      console.error('❌ Error getting all MOs:', error);
      return [];
    }
  }

  /**
   * Delete a downloaded MO
   * @param {string} refNo - Reference number
   * @returns {Promise<boolean>}
   */
  async deleteMO(refNo) {
    try {
      console.log('🗑️ Deleting MO:', refNo);
      
      const downloadedMOs = await this.getAllMOs();
      const filteredMOs = downloadedMOs.filter(mo => mo.refNo !== refNo);
      
      await SecureDataService.setEncryptedItem(STORAGE_KEYS.DOWNLOADED_MOS, filteredMOs);
      
      // Clear cache
      this.cache.delete(`mo_${refNo}`);
      
      // Update storage stats
      await this.updateStorageStats();
      
      return true;
    } catch (error) {
      console.error('❌ Error deleting MO:', error);
      return false;
    }
  }

  /**
   * Save download queue
   * @param {Array} queue - Download queue array
   * @returns {Promise<boolean>}
   */
  async saveDownloadQueue(queue) {
    try {
      await AsyncStorage.setItem(STORAGE_KEYS.DOWNLOAD_QUEUE, JSON.stringify(queue));
      return true;
    } catch (error) {
      console.error('❌ Error saving download queue:', error);
      return false;
    }
  }

  /**
   * Get download queue
   * @returns {Promise<Array>}
   */
  async getDownloadQueue() {
    try {
      const data = await AsyncStorage.getItem(STORAGE_KEYS.DOWNLOAD_QUEUE);
      return data ? JSON.parse(data) : [];
    } catch (error) {
      console.error('❌ Error getting download queue:', error);
      return [];
    }
  }

  /**
   * Add download history record
   * @param {Object} record - Download history record
   * @returns {Promise<boolean>}
   */
  async addDownloadHistory(record) {
    try {
      const history = await this.getDownloadHistory();
      
      const historyEntry = {
        refNo: record.refNo,
        timestamp: new Date().toISOString(),
        status: record.status, // 'success' | 'failed'
        size: record.size || 0,
        duration: record.duration || 0,
        error: record.error || null
      };
      
      history.unshift(historyEntry); // Add to beginning
      
      // Keep only last 100 records
      if (history.length > 100) {
        history.splice(100);
      }
      
      await AsyncStorage.setItem(STORAGE_KEYS.DOWNLOAD_HISTORY, JSON.stringify(history));
      return true;
    } catch (error) {
      console.error('❌ Error adding download history:', error);
      return false;
    }
  }

  /**
   * Get download history
   * @param {number} limit - Maximum records to return
   * @returns {Promise<Array>}
   */
  async getDownloadHistory(limit = 50) {
    try {
      const data = await AsyncStorage.getItem(STORAGE_KEYS.DOWNLOAD_HISTORY);
      const history = data ? JSON.parse(data) : [];
      return limit ? history.slice(0, limit) : history;
    } catch (error) {
      console.error('❌ Error getting download history:', error);
      return [];
    }
  }

  /**
   * Save available MO's metadata (from API)
   * @param {Array} moList - Lightweight MO list from server
   * @returns {Promise<boolean>}
   */
  async saveAvailableMOs(moList) {
    try {
      const metadata = {
        timestamp: new Date().toISOString(),
        count: moList.length,
        data: moList
      };
      
      await AsyncStorage.setItem(STORAGE_KEYS.AVAILABLE_MOS, JSON.stringify(metadata));
      return true;
    } catch (error) {
      console.error('❌ Error saving available MOs:', error);
      return false;
    }
  }

  /**
   * Get available MO's metadata
   * @returns {Promise<Object>}
   */
  async getAvailableMOs() {
    try {
      const data = await AsyncStorage.getItem(STORAGE_KEYS.AVAILABLE_MOS);
      return data ? JSON.parse(data) : { timestamp: null, count: 0, data: [] };
    } catch (error) {
      console.error('❌ Error getting available MOs:', error);
      return { timestamp: null, count: 0, data: [] };
    }
  }

  /**
   * Update last sync timestamp
   * @returns {Promise<boolean>}
   */
  async updateLastSync() {
    try {
      const timestamp = new Date().toISOString();
      await AsyncStorage.setItem(STORAGE_KEYS.LAST_SYNC, timestamp);
      return true;
    } catch (error) {
      console.error('❌ Error updating last sync:', error);
      return false;
    }
  }

  /**
   * Get last sync timestamp
   * @returns {Promise<string|null>}
   */
  async getLastSync() {
    try {
      return await AsyncStorage.getItem(STORAGE_KEYS.LAST_SYNC);
    } catch (error) {
      console.error('❌ Error getting last sync:', error);
      return null;
    }
  }

  /**
   * Save download settings
   * @param {Object} settings - User preferences
   * @returns {Promise<boolean>}
   */
  async saveSettings(settings) {
    try {
      await AsyncStorage.setItem(STORAGE_KEYS.DOWNLOAD_SETTINGS, JSON.stringify(settings));
      return true;
    } catch (error) {
      console.error('❌ Error saving settings:', error);
      return false;
    }
  }

  /**
   * Get download settings
   * @returns {Promise<Object>}
   */
  async getSettings() {
    try {
      const data = await AsyncStorage.getItem(STORAGE_KEYS.DOWNLOAD_SETTINGS);
      
      // Default settings
      const defaultSettings = {
        autoDownload: true,
        downloadOnWiFiOnly: false,
        maxConcurrentDownloads: 3,
        downloadImageQuality: 'medium',
        syncInterval: 15,
        keepDownloadHistory: 30,
        maxStorageSize: 500,
        autoRetryFailed: true,
        notifyOnNewMO: true
      };
      
      return data ? { ...defaultSettings, ...JSON.parse(data) } : defaultSettings;
    } catch (error) {
      console.error('❌ Error getting settings:', error);
      return {};
    }
  }

  /**
   * Update storage statistics
   * @returns {Promise<Object>}
   */
  async updateStorageStats() {
    try {
      const downloadedMOs = await this.getAllMOs();
      const history = await this.getDownloadHistory();
      
      // Calculate sizes (rough estimate)
      const mosSize = JSON.stringify(downloadedMOs).length;
      const historySize = JSON.stringify(history).length;
      
      const stats = {
        totalMOs: downloadedMOs.length,
        totalSize: Math.round((mosSize + historySize) / 1024), // KB
        lastUpdated: new Date().toISOString(),
        downloadedToday: history.filter(h => {
          const today = new Date().toDateString();
          return new Date(h.timestamp).toDateString() === today;
        }).length
      };
      
      await AsyncStorage.setItem(STORAGE_KEYS.STORAGE_STATS, JSON.stringify(stats));
      return stats;
    } catch (error) {
      console.error('❌ Error updating storage stats:', error);
      return null;
    }
  }

  /**
   * Get storage statistics
   * @returns {Promise<Object>}
   */
  async getStorageStats() {
    try {
      const data = await AsyncStorage.getItem(STORAGE_KEYS.STORAGE_STATS);
      return data ? JSON.parse(data) : { totalMOs: 0, totalSize: 0, downloadedToday: 0 };
    } catch (error) {
      console.error('❌ Error getting storage stats:', error);
      return { totalMOs: 0, totalSize: 0, downloadedToday: 0 };
    }
  }

  /**
   * Clear all downloaded data
   * @returns {Promise<boolean>}
   */
  async clearAllData() {
    try {
      console.log('🗑️ Clearing all downloaded data...');
      
      await AsyncStorage.multiRemove([
        STORAGE_KEYS.DOWNLOADED_MOS,
        STORAGE_KEYS.DOWNLOAD_QUEUE,
        STORAGE_KEYS.DOWNLOAD_HISTORY,
        STORAGE_KEYS.AVAILABLE_MOS,
        STORAGE_KEYS.STORAGE_STATS
      ]);
      
      // Clear cache
      this.cache.clear();
      
      console.log('✅ All data cleared');
      return true;
    } catch (error) {
      console.error('❌ Error clearing all data:', error);
      return false;
    }
  }

  /**
   * Export all data for backup
   * @returns {Promise<Object|null>}
   */
  async exportData() {
    try {
      const [downloadedMOs, queue, history, available, settings, stats] = await Promise.all([
        this.getAllMOs(),
        this.getDownloadQueue(),
        this.getDownloadHistory(),
        this.getAvailableMOs(),
        this.getSettings(),
        this.getStorageStats()
      ]);
      
      return {
        exportDate: new Date().toISOString(),
        version: '1.0',
        data: {
          downloadedMOs,
          queue,
          history,
          available,
          settings,
          stats
        }
      };
    } catch (error) {
      console.error('❌ Error exporting data:', error);
      return null;
    }
  }

  /**
   * Import data from backup
   * @param {Object} backupData - Exported data object
   * @returns {Promise<boolean>}
   */
  async importData(backupData) {
    try {
      console.log('📥 Importing backup data...');
      
      if (!backupData || !backupData.data) {
        throw new Error('Invalid backup data');
      }
      
      const { downloadedMOs, queue, history, available, settings } = backupData.data;
      
      await Promise.all([
        SecureDataService.setEncryptedItem(STORAGE_KEYS.DOWNLOADED_MOS, downloadedMOs || []),
        AsyncStorage.setItem(STORAGE_KEYS.DOWNLOAD_QUEUE, JSON.stringify(queue || [])),
        AsyncStorage.setItem(STORAGE_KEYS.DOWNLOAD_HISTORY, JSON.stringify(history || [])),
        AsyncStorage.setItem(STORAGE_KEYS.AVAILABLE_MOS, JSON.stringify(available || {})),
        AsyncStorage.setItem(STORAGE_KEYS.DOWNLOAD_SETTINGS, JSON.stringify(settings || {}))
      ]);
      
      await this.updateStorageStats();
      
      console.log('✅ Data imported successfully');
      return true;
    } catch (error) {
      console.error('❌ Error importing data:', error);
      return false;
    }
  }
}

// Export singleton instance
export default new StorageManager();
