import React, { useState, useEffect } from 'react';
import { StyleSheet, Text, View, Modal, TouchableOpacity, ScrollView, ActivityIndicator, Animated } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import DownloadManager from '../services/DownloadManager';
import StorageManager from '../services/StorageManager';

/**
 * DownloadMonitor - Bottom sheet to monitor download status
 * Shows: pending, downloading, completed, failed MO's
 */
export default function DownloadMonitor({ visible, onClose }) {
  const [statistics, setStatistics] = useState({
    total: 0,
    pending: 0,
    downloading: 0,
    failed: 0,
    successToday: 0,
    storageUsed: 0,
    lastSync: null
  });
  
  const [queue, setQueue] = useState([]);
  const [history, setHistory] = useState([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState('overview'); // overview, downloading, pending, failed, history
  const [slideAnim] = useState(new Animated.Value(1000)); // Start off-screen

  // Animate slide up/down
  useEffect(() => {
    if (visible) {
      Animated.spring(slideAnim, {
        toValue: 0,
        useNativeDriver: true,
        tension: 65,
        friction: 11,
      }).start();
    } else {
      Animated.timing(slideAnim, {
        toValue: 1000,
        duration: 250,
        useNativeDriver: true,
      }).start();
    }
  }, [visible]);

  // Load data when modal opens
  useEffect(() => {
    if (visible) {
      loadData();
      
      // Subscribe to download events
      const unsubscribe = DownloadManager.subscribe(handleDownloadEvent);
      
      return () => unsubscribe();
    }
  }, [visible]);

  // Handle download events
  const handleDownloadEvent = (event) => {
    console.log('📊 Download event:', event.type);
    loadData(); // Reload data on any event
  };

  // Load statistics and queue data
  const loadData = async () => {
    try {
      const [stats, queueData, historyData] = await Promise.all([
        DownloadManager.getDownloadStatistics(),
        StorageManager.getDownloadQueue(),
        StorageManager.getDownloadHistory(10)
      ]);
      
      setStatistics(stats);
      setQueue(queueData);
      setHistory(historyData);
    } catch (error) {
      console.error('Error loading download data:', error);
    }
  };

  // Manual sync
  const handleSync = async () => {
    setIsRefreshing(true);
    await DownloadManager.checkForNewMOs();
    await loadData();
    setIsRefreshing(false);
  };

  // Retry failed download
  const handleRetry = async (refNo) => {
    await DownloadManager.retryDownload(refNo);
  };

  // Format time ago
  const formatTimeAgo = (timestamp) => {
    if (!timestamp) return 'Never';
    
    const now = new Date();
    const then = new Date(timestamp);
    const seconds = Math.floor((now - then) / 1000);
    
    if (seconds < 60) return `${seconds}s ago`;
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
    if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
    return `${Math.floor(seconds / 86400)}d ago`;
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <TouchableOpacity 
        style={styles.overlay}
        activeOpacity={1} 
        onPress={onClose}
      />
      
      <Animated.View 
        style={[
          styles.bottomSheetContainer,
          { transform: [{ translateY: slideAnim }] }
        ]}
      >
        <View style={styles.bottomSheet}>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <Ionicons name="download-outline" size={24} color="#3b82f6" />
              <Text style={styles.headerTitle}>Download Status</Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeButton}>
              <Ionicons name="close" size={24} color="#6b7280" />
            </TouchableOpacity>
          </View>

          {/* Tabs */}
          <View style={styles.tabContainer}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabScrollContent}>
              <TouchableOpacity 
                style={[styles.tab, activeTab === 'overview' && styles.tabActive]}
                onPress={() => setActiveTab('overview')}
              >
                <Text style={[styles.tabText, activeTab === 'overview' && styles.tabTextActive]}>
                  Overview
                </Text>
              </TouchableOpacity>
              
              <TouchableOpacity 
                style={[styles.tab, activeTab === 'pending' && styles.tabActive]}
                onPress={() => setActiveTab('pending')}
              >
                <Ionicons 
                  name="time" 
                  size={16} 
                  color={activeTab === 'pending' ? '#f59e0b' : '#6b7280'} 
                />
                <Text style={[styles.tabText, activeTab === 'pending' && styles.tabTextActive]}>
                  Pending ({statistics.pending})
                </Text>
              </TouchableOpacity>
              
              <TouchableOpacity 
                style={[styles.tab, activeTab === 'failed' && styles.tabActive]}
                onPress={() => setActiveTab('failed')}
              >
                <Ionicons 
                  name="alert-circle" 
                  size={16} 
                  color={activeTab === 'failed' ? '#ef4444' : '#6b7280'} 
                />
                <Text style={[styles.tabText, activeTab === 'failed' && styles.tabTextActive]}>
                  Failed ({statistics.failed})
                </Text>
              </TouchableOpacity>
              
              <TouchableOpacity 
                style={[styles.tab, activeTab === 'history' && styles.tabActive]}
                onPress={() => setActiveTab('history')}
              >
                <Ionicons 
                  name="time-outline" 
                  size={16} 
                  color={activeTab === 'history' ? '#10b981' : '#6b7280'} 
                />
                <Text style={[styles.tabText, activeTab === 'history' && styles.tabTextActive]}>
                  History
                </Text>
              </TouchableOpacity>
            </ScrollView>
          </View>

          <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
            {/* Overview Tab */}
            {activeTab === 'overview' && (
              <View>
                {/* Statistics */}
                <View style={styles.statsContainer}>
                  <View style={styles.statsGrid}>
                    <View style={styles.statBox}>
                      <Text style={styles.statValue}>{statistics.total}</Text>
                      <Text style={styles.statLabel}>Downloaded</Text>
                    </View>
                    
                    <View style={styles.statBox}>
                      <Text style={[styles.statValue, { color: '#f59e0b' }]}>{statistics.pending}</Text>
                      <Text style={styles.statLabel}>Pending</Text>
                    </View>
                    
                    <View style={styles.statBox}>
                      <Text style={[styles.statValue, { color: '#3b82f6' }]}>{statistics.downloading}</Text>
                      <Text style={styles.statLabel}>Downloading</Text>
                    </View>
                    
                    <View style={styles.statBox}>
                      <Text style={[styles.statValue, { color: '#ef4444' }]}>{statistics.failed}</Text>
                      <Text style={styles.statLabel}>Failed</Text>
                    </View>
                  </View>

                  <View style={styles.infoRow}>
                    <Text style={styles.infoLabel}>Storage Used:</Text>
                    <Text style={styles.infoValue}>{statistics.storageUsed} KB</Text>
                  </View>
                  
                  <View style={styles.infoRow}>
                    <Text style={styles.infoLabel}>Last Sync:</Text>
                    <Text style={styles.infoValue}>{formatTimeAgo(statistics.lastSync)}</Text>
                  </View>
                </View>

                {/* Active Downloads - Show in Overview */}
                {queue.filter(item => item.status === 'downloading').length > 0 && (
                  <View style={styles.section}>
                    <Text style={styles.sectionTitle}>🔄 Downloading Now</Text>
                    {queue
                      .filter(item => item.status === 'downloading')
                      .map((item, index) => (
                        <View key={index} style={styles.downloadItem}>
                          <View style={styles.downloadInfo}>
                            <Text style={styles.downloadRefNo}>{item.refNo}</Text>
                            <Text style={styles.downloadStatus}>
                              {item.progress || 0}% complete
                            </Text>
                          </View>
                          
                          <View style={styles.progressBarContainer}>
                            <View 
                              style={[
                                styles.progressBar, 
                                { width: `${item.progress || 0}%` }
                              ]} 
                            />
                          </View>
                          
                          <ActivityIndicator size="small" color="#3b82f6" />
                        </View>
                      ))}
                  </View>
                )}

                {/* Quick Actions */}
                <View style={styles.quickActions}>
                  {statistics.pending > 0 && (
                    <TouchableOpacity 
                      style={styles.quickActionCard}
                      onPress={() => setActiveTab('pending')}
                    >
                      <Ionicons name="time" size={24} color="#f59e0b" />
                      <Text style={styles.quickActionTitle}>{statistics.pending} Pending</Text>
                      <Text style={styles.quickActionSubtitle}>Waiting in queue</Text>
                    </TouchableOpacity>
                  )}
                  
                  {statistics.failed > 0 && (
                    <TouchableOpacity 
                      style={styles.quickActionCard}
                      onPress={() => setActiveTab('failed')}
                    >
                      <Ionicons name="alert-circle" size={24} color="#ef4444" />
                      <Text style={styles.quickActionTitle}>{statistics.failed} Failed</Text>
                      <Text style={styles.quickActionSubtitle}>Tap to retry</Text>
                    </TouchableOpacity>
                  )}
                </View>

                {queue.length === 0 && (
                  <View style={styles.emptyState}>
                    <Ionicons name="checkmark-done-circle-outline" size={64} color="#10b981" />
                    <Text style={styles.emptyTitle}>All Caught Up!</Text>
                    <Text style={styles.emptySubtitle}>No downloads in progress</Text>
                  </View>
                )}
              </View>
            )}

            {/* Pending Tab */}
            {activeTab === 'pending' && (
              <View style={styles.section}>
                {queue.filter(item => item.status === 'pending').length > 0 ? (
                  queue
                    .filter(item => item.status === 'pending')
                    .map((item, index) => (
                      <View key={index} style={styles.queueItem}>
                        <Ionicons name="time-outline" size={20} color="#f59e0b" />
                        <View style={styles.queueInfo}>
                          <Text style={styles.queueRefNo}>{item.refNo}</Text>
                          <Text style={styles.queueTime}>Queued {formatTimeAgo(item.queuedAt)}</Text>
                        </View>
                      </View>
                    ))
                ) : (
                  <View style={styles.emptyState}>
                    <Ionicons name="time-outline" size={64} color="#9ca3af" />
                    <Text style={styles.emptyTitle}>No Pending Downloads</Text>
                    <Text style={styles.emptySubtitle}>Queue is empty</Text>
                  </View>
                )}
              </View>
            )}

            {/* Failed Tab */}
            {activeTab === 'failed' && (
              <View style={styles.section}>
                {queue.filter(item => item.status === 'failed').length > 0 ? (
                  queue
                    .filter(item => item.status === 'failed')
                    .map((item, index) => (
                      <View key={index} style={styles.failedItem}>
                        <View style={styles.failedInfo}>
                          <View style={styles.failedHeader}>
                            <Ionicons name="alert-circle" size={20} color="#ef4444" />
                            <Text style={styles.failedRefNo}>{item.refNo}</Text>
                          </View>
                          <Text style={styles.failedError}>{item.error || 'Download failed'}</Text>
                          <Text style={styles.failedRetry}>Retry attempts: {item.retryCount}</Text>
                        </View>
                        
                        <TouchableOpacity 
                          style={styles.retryButton}
                          onPress={() => handleRetry(item.refNo)}
                        >
                          <Ionicons name="refresh" size={20} color="#3b82f6" />
                        </TouchableOpacity>
                      </View>
                    ))
                ) : (
                  <View style={styles.emptyState}>
                    <Ionicons name="checkmark-circle-outline" size={64} color="#10b981" />
                    <Text style={styles.emptyTitle}>No Failed Downloads</Text>
                    <Text style={styles.emptySubtitle}>All downloads successful!</Text>
                  </View>
                )}
              </View>
            )}

            {/* History Tab */}
            {activeTab === 'history' && (
              <View style={styles.section}>
                {history.length > 0 ? (
                  history.map((item, index) => (
                    <View key={index} style={styles.historyItem}>
                      <Ionicons 
                        name={item.status === 'success' ? 'checkmark-circle' : 'close-circle'} 
                        size={18} 
                        color={item.status === 'success' ? '#10b981' : '#ef4444'} 
                      />
                      <View style={styles.historyInfo}>
                        <Text style={styles.historyRefNo}>{item.refNo}</Text>
                        <Text style={styles.historyTime}>{formatTimeAgo(item.timestamp)}</Text>
                      </View>
                      <Text style={styles.historySize}>
                        {Math.round(item.size / 1024)}KB
                      </Text>
                    </View>
                  ))
                ) : (
                  <View style={styles.emptyState}>
                    <Ionicons name="time-outline" size={64} color="#9ca3af" />
                    <Text style={styles.emptyTitle}>No Download History</Text>
                    <Text style={styles.emptySubtitle}>History will appear after downloads</Text>
                  </View>
                )}
              </View>
            )}
          </ScrollView>

          {/* Action Buttons */}
          <View style={styles.footer}>
            <TouchableOpacity 
              style={[styles.actionButton, isRefreshing && styles.actionButtonDisabled]}
              onPress={handleSync}
              disabled={isRefreshing}
            >
              {isRefreshing ? (
                <ActivityIndicator size="small" color="#ffffff" />
              ) : (
                <Ionicons name="sync" size={20} color="#ffffff" />
              )}
              <Text style={styles.actionButtonText}>
                {isRefreshing ? 'Syncing...' : 'Sync Now'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  bottomSheetContainer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: '85%',
  },
  bottomSheet: {
    flex: 1,
    backgroundColor: '#ffffff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 10,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#e5e7eb',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#1f2937',
  },
  closeButton: {
    padding: 4,
  },
  tabContainer: {
    borderBottomWidth: 1,
    borderBottomColor: '#e5e7eb',
    backgroundColor: '#f9fafb',
  },
  tabScrollContent: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    gap: 8,
  },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: 'transparent',
    gap: 6,
  },
  tabActive: {
    backgroundColor: '#ffffff',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  tabText: {
    fontSize: 14,
    fontWeight: '500',
    color: '#6b7280',
  },
  tabTextActive: {
    color: '#1f2937',
    fontWeight: '600',
  },
  content: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 10,
  },
  statsContainer: {
    marginBottom: 24,
  },
  quickActions: {
    gap: 12,
    marginBottom: 20,
  },
  quickActionCard: {
    backgroundColor: '#f9fafb',
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e5e7eb',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  quickActionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1f2937',
    flex: 1,
  },
  quickActionSubtitle: {
    fontSize: 12,
    color: '#6b7280',
    position: 'absolute',
    bottom: 12,
    left: 52,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#374151',
    marginBottom: 12,
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 16,
  },
  statBox: {
    flex: 1,
    minWidth: '45%',
    backgroundColor: '#f9fafb',
    padding: 16,
    borderRadius: 8,
    alignItems: 'center',
  },
  statValue: {
    fontSize: 24,
    fontWeight: '700',
    color: '#10b981',
    marginBottom: 4,
  },
  statLabel: {
    fontSize: 12,
    color: '#6b7280',
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#f3f4f6',
  },
  infoLabel: {
    fontSize: 14,
    color: '#6b7280',
  },
  infoValue: {
    fontSize: 14,
    fontWeight: '600',
    color: '#374151',
  },
  section: {
    marginBottom: 20,
  },
  downloadItem: {
    backgroundColor: '#eff6ff',
    padding: 12,
    borderRadius: 8,
    marginBottom: 8,
  },
  downloadInfo: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  downloadRefNo: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1f2937',
  },
  downloadStatus: {
    fontSize: 12,
    color: '#3b82f6',
  },
  progressBarContainer: {
    height: 6,
    backgroundColor: '#dbeafe',
    borderRadius: 3,
    marginBottom: 8,
    overflow: 'hidden',
  },
  progressBar: {
    height: '100%',
    backgroundColor: '#3b82f6',
    borderRadius: 3,
  },
  queueItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fef3c7',
    padding: 12,
    borderRadius: 8,
    marginBottom: 8,
    gap: 12,
  },
  queueInfo: {
    flex: 1,
  },
  queueRefNo: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1f2937',
  },
  queueTime: {
    fontSize: 12,
    color: '#92400e',
  },
  failedItem: {
    flexDirection: 'row',
    backgroundColor: '#fee2e2',
    padding: 12,
    borderRadius: 8,
    marginBottom: 8,
    gap: 12,
  },
  failedInfo: {
    flex: 1,
  },
  failedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  failedRefNo: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1f2937',
  },
  failedError: {
    fontSize: 12,
    color: '#991b1b',
    marginBottom: 4,
  },
  failedRetry: {
    fontSize: 11,
    color: '#6b7280',
  },
  retryButton: {
    padding: 8,
  },
  historyItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#f3f4f6',
    gap: 12,
  },
  historyInfo: {
    flex: 1,
  },
  historyRefNo: {
    fontSize: 14,
    fontWeight: '500',
    color: '#374151',
  },
  historyTime: {
    fontSize: 12,
    color: '#9ca3af',
  },
  historySize: {
    fontSize: 12,
    color: '#6b7280',
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: 40,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#10b981',
    marginTop: 16,
    marginBottom: 8,
  },
  emptySubtitle: {
    fontSize: 14,
    color: '#9ca3af',
  },
  footer: {
    padding: 20,
    borderTopWidth: 1,
    borderTopColor: '#e5e7eb',
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#3b82f6',
    padding: 14,
    borderRadius: 8,
    gap: 8,
  },
  actionButtonDisabled: {
    opacity: 0.6,
  },
  actionButtonText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '600',
  },
});
