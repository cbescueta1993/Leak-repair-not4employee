import { makeObservable, observable, action } from 'mobx';

/**
 * GisCustomerStore - Legacy stub
 * This is a placeholder to prevent import errors.
 * The actual customer data is now handled by customerDatabase.js
 */
class GisCustomerStore {
  constructor() {
    // Observable properties (for compatibility)
    this.customerDataCount = 0;
    this.customerDataStatus = 'none';
    this.isDownloading = false;
    this.downloadProgress = 0;

    // Added for Dashboard compatibility
    this.showDownloadPrompt = false;
    this.downloadComplete = false;
    this.newCustomersAvailable = false;
    this.resumeDownload = false;
    this.downloadedRecords = 0;

    // Make properties observable if mobx is available
    try {
      makeObservable(this, {
        customerDataCount: observable,
        customerDataStatus: observable,
        isDownloading: observable,
        downloadProgress: observable,
        showDownloadPrompt: observable,
        downloadComplete: observable,
        newCustomersAvailable: observable,
        resumeDownload: observable,
        downloadedRecords: observable,

        setCustomerDataCount: action,
        setCustomerDataStatus: action,
        setIsDownloading: action,
        setDownloadProgress: action,
        setShowDownloadPrompt: action,
        setDownloadComplete: action,
        setNewCustomersAvailable: action,
        setResumeDownload: action,
        setDownloadedRecords: action,
      });
    } catch (error) {
      // MobX not available or not configured
      console.log('[GisCustomerStore] MobX not available, using plain properties');
    }
  }

  // Action methods
  setCustomerDataCount(count) {
    this.customerDataCount = count;
  }

  setCustomerDataStatus(status) {
    this.customerDataStatus = status;
  }

  setIsDownloading(value) {
    this.isDownloading = value;
  }

  setDownloadProgress(progress) {
    this.downloadProgress = progress;
  }

  setShowDownloadPrompt(value) {
    this.showDownloadPrompt = value;
  }

  setDownloadComplete(value) {
    this.downloadComplete = value;
  }

  setNewCustomersAvailable(value) {
    this.newCustomersAvailable = value;
  }

  setResumeDownload(value) {
    this.resumeDownload = value;
  }

  setDownloadedRecords(value) {
    this.downloadedRecords = value;
  }

  // Legacy methods (no-op)
  async checkCustomerDataStatus() {
    console.log('[GisCustomerStore] Legacy method - use customerDatabase.js instead');
    return { count: 0, status: 'none' };
  }

  async updateCustomerManifestComplete() {
    console.log('[GisCustomerStore] Legacy method - use customerDatabase.js instead');
  }
}

export default GisCustomerStore;
