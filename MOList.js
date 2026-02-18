import React, { useState, useEffect } from 'react';
import { StyleSheet, Text, View, SafeAreaView, StatusBar, TouchableOpacity, FlatList, TextInput, Platform, Alert, ActivityIndicator, TouchableWithoutFeedback } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AppHeader from './components/AppHeader';
import ApiService from './services/ApiService';
import LoadingOverlay from './components/LoadingOverlay';
import DownloadMonitor from './components/DownloadMonitor';
import DownloadManager from './services/DownloadManager';
import StorageManager from './services/StorageManager';

export default function MOList({ onNavigate, onMenuPress, onBackPress }) {
  const insets = useSafeAreaInsets();
  const headerPaddingTop = Math.max(insets.top, Platform.OS === 'android' ? StatusBar.currentHeight || 0 : 0) + 12;
  
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedFilter, setSelectedFilter] = useState('investigation'); // Default to 'investigation' for temporary focus
  const [selectedItems, setSelectedItems] = useState([]);
  const [selectAll, setSelectAll] = useState(false);
  const [moList, setMoList] = useState([]);
  const [isLoading, setIsLoading] = useState(true); // Back to true for initial load
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(false); // Track if data has been loaded
  const [showDownloadMonitor, setShowDownloadMonitor] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [downloadStats, setDownloadStats] = useState({ downloading: 0, pending: 0, failed: 0 });

  // Transform downloaded MO data to match the expected format
  const transformDownloadedData = (downloadedMOs) => {
    return downloadedMOs.map(item => {
      // Data is already transformed when downloaded, just extract it
      return {
        ...item.data,
        id: item.data.refNo || item.data.id,
        downloadedAt: item.downloadedAt,
        isDownloaded: true
      };
    });
  };

  // Load downloaded MO's from local storage
  const loadDownloadedMOs = async (showLoading = true) => {
    try {
      // Show loading overlay only on first load
      if (showLoading && !hasLoaded) {
        setIsLoading(true);
      } else if (!showLoading) {
        setRefreshing(true);
      }
      setError('');

      console.log('📱 Loading downloaded MO\'s from local storage...');
      
      // Run migration for old data format (if needed)
      await StorageManager.migrateLeakTypeLabels();
      
      // Get downloaded MO's from local storage
      const downloadedMOs = await StorageManager.getAllMOs();
      console.log(`📦 Found ${downloadedMOs.length} downloaded MO\'s`);
      
      if (downloadedMOs.length > 0) {
        const transformedData = transformDownloadedData(downloadedMOs);
        setMoList(transformedData);
        setHasLoaded(true);
      } else {
        // No downloaded MO's yet
        setMoList([]);
        setHasLoaded(true);
      }

      // Update download statistics
      await updateDownloadStats();

    } catch (error) {
      setError('Error loading downloaded MO\'s');
      console.error('Load error:', error);
    } finally {
      setIsLoading(false);
      setRefreshing(false);
    }
  };

  // Update download statistics
  const updateDownloadStats = async () => {
    try {
      const stats = await DownloadManager.getDownloadStatistics();
      setDownloadStats({
        downloading: stats.downloading,
        pending: stats.pending,
        failed: stats.failed
      });
    } catch (error) {
      console.error('Error updating stats:', error);
    }
  };

  // Initialize download system and load data on mount
  useEffect(() => {
    console.log('🚀 MOList: Initializing...');
    
    // Load downloaded MO's from local storage
    loadDownloadedMOs(true);
    
    // Check for new MO's and auto-download
    DownloadManager.checkForNewMOs();
    
    // Subscribe to download events
    const unsubscribe = DownloadManager.subscribe(handleDownloadEvent);
    
    return () => {
      unsubscribe();
    };
  }, []);

  // Handle download events from DownloadManager
  const handleDownloadEvent = (event) => {
    console.log('📥 Download event:', event.type);
    
    switch (event.type) {
      case 'new_mos_found':
        console.log(`🆕 ${event.count} new MO's are being downloaded...`);
        updateDownloadStats();
        break;
        
      case 'download_complete':
        console.log(`✅ Download complete: ${event.refNo}`);
        loadDownloadedMOs(false); // Reload list
        updateDownloadStats();
        break;
        
      case 'download_failed':
        console.log(`❌ Download failed: ${event.refNo}`);
        updateDownloadStats();
        break;
        
      case 'sync_complete':
        console.log('✅ Sync complete');
        loadDownloadedMOs(false);
        updateDownloadStats();
        break;
        
      case 'connection_lost':
        setIsOnline(false);
        break;
        
      case 'connection_restored':
        setIsOnline(true);
        break;
    }
  };

  // Handle refresh - sync with server and reload
  const handleRefresh = async () => {
    setRefreshing(true);
    await DownloadManager.checkForNewMOs(); // Check for new MO's
    await loadDownloadedMOs(false); // Reload from storage
    setRefreshing(false);
  };

  const handleMOClick = (mo) => {
    // Navigate to Investigation Report for investigation orders
    if (mo.status === 'investigation') {
      // Pass the maintenance order data to the investigation report
      console.log('Navigating to Investigation Report with MO data:', mo);
      onNavigate('investigationReport', mo);
    } else {
      Alert.alert(
        'MO Details',
        `Reference No: ${mo.id}\nComplainant: ${mo.complainantName}\nLocation: ${mo.location}\nM.O. Type: ${mo.moType}\nDate Reported: ${mo.dateReported}`,
        [
          { text: 'Close', style: 'default' }
        ]
      );
    }
  };

  const handleItemSelect = (itemId) => {
    if (selectedItems.includes(itemId)) {
      setSelectedItems(selectedItems.filter(id => id !== itemId));
    } else {
      setSelectedItems([...selectedItems, itemId]);
    }
  };

  const handleSelectAll = () => {
    if (selectAll) {
      setSelectedItems([]);
      setSelectAll(false);
    } else {
      setSelectedItems(moList.map(item => item.id));
      setSelectAll(true);
    }
  };

  // Update selectAll state when selectedItems changes
  React.useEffect(() => {
    if (selectedItems.length === moList.length) {
      setSelectAll(true);
    } else {
      setSelectAll(false);
    }
  }, [selectedItems, moList.length]);

  // Filter and search the MO list
  const filteredMOList = moList.filter(mo => {
    // Filter by status
    if (selectedFilter === 'investigation' && mo.status !== 'investigation') {
      return false;
    }
    // For completed filter, return empty array since we don't have completed data indicator yet
    if (selectedFilter === 'completed') {
      return false;
    }
    
    // Search filter
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      return (
        mo.id.toLowerCase().includes(query) ||
        mo.complainantName.toLowerCase().includes(query) ||
        mo.location.toLowerCase().includes(query) ||
        mo.moType.toLowerCase().includes(query)
      );
    }
    
    return true;
  });

  const renderListHeader = () => (
    <>
      {/* Search Bar */}
      <View style={styles.searchContainer}>
        <View style={styles.searchBar}>
          <Ionicons name="search" size={20} color="#9ca3af" />
          <TextInput
            style={styles.searchInput}
            placeholder="Search"
            placeholderTextColor="#9ca3af"
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
        </View>
        <TouchableOpacity style={styles.filterIcon}>
          <Ionicons name="filter" size={20} color="#6683F5" />
        </TouchableOpacity>
      </View>
      
      {/* Legends */}
      <View style={styles.legendsContainer}>
        <Text style={styles.legendsTitle}>Legends:</Text>
        <View style={styles.legendItems}>
          <TouchableOpacity 
            style={styles.legendItem}
            onPress={() => setSelectedFilter('investigation')}
          >
            <View style={[
              styles.legendCircle, 
              { backgroundColor: selectedFilter === 'investigation' ? '#3b82f6' : 'transparent' },
              { borderColor: '#3b82f6' }
            ]} />
            <Text style={styles.legendText}>For Investigation</Text>
          </TouchableOpacity>
          
          <TouchableOpacity 
            style={styles.legendItem}
            onPress={() => setSelectedFilter('completed')}
          >
            <View style={[
              styles.legendCircle, 
              { backgroundColor: selectedFilter === 'completed' ? '#10b981' : 'transparent' },
              { borderColor: '#10b981' }
            ]} />
            <Text style={styles.legendText}>Completed</Text>
          </TouchableOpacity>
        </View>
        
        <TouchableOpacity 
          style={styles.selectAllContainer}
          onPress={handleSelectAll}
        >
          <View style={[
            styles.radioButton, 
            { borderColor: selectAll ? '#3b82f6' : '#9ca3af' }
          ]}>
            {selectAll && <View style={styles.radioButtonSelected} />}
          </View>
          <Text style={styles.selectAllText}>Select All</Text>
        </TouchableOpacity>
      </View>
    </>
  );

  const renderMOItem = ({ item: mo }) => (
    <TouchableOpacity 
      style={[styles.moCard, { borderLeftColor: mo.borderColor }]}
      onPress={() => handleMOClick(mo)}
      activeOpacity={0.7}
      delayPressIn={50}
      delayPressOut={50}
    >
      {/* Radio Button */}
      <TouchableWithoutFeedback 
        onPress={() => handleItemSelect(mo.id)}
        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
      >
        <View style={styles.radioButtonContainer}>
          <View style={[
            styles.radioButton, 
            { borderColor: selectedItems.includes(mo.id) ? '#3b82f6' : '#9ca3af' }
          ]}>
            {selectedItems.includes(mo.id) && <View style={styles.radioButtonSelected} />}
          </View>
        </View>
      </TouchableWithoutFeedback>
      
      {/* MO Content */}
      <View style={styles.moContent}>
        <View style={styles.moRow}>
          <Text style={styles.moLabel}>Reference No:</Text>
          <Text style={styles.moValue}>{mo.id}</Text>
        </View>
        
        <View style={styles.moRow}>
          <Text style={styles.moLabel}>Complainant Name:</Text>
          <Text style={styles.moValue}>{mo.complainantName}</Text>
        </View>
        
        <View style={styles.moRow}>
          <Text style={styles.moLabel}>Location:</Text>
          <Text style={styles.moValue}>{mo.location}</Text>
        </View>
        
        <View style={styles.moRow}>
          <Text style={styles.moLabel}>M.O. Type:</Text>
          <Text style={styles.moValue}>{mo.moType}</Text>
        </View>
        
        <View style={styles.moRow}>
          <Text style={styles.moLabel}>Date Reported:</Text>
          <Text style={styles.moValue}>{mo.dateReported}</Text>
        </View>
        <View style={styles.moRow}>
          <Text style={styles.moLabel}>Dispatch Stat:</Text>
          <Text style={styles.moValue}>{mo.originalData?.DispatchStat || mo.originalData?.dispatchStat || 'N/A'}</Text>
        </View>
        <View style={styles.moRow}>
          <Text style={styles.moLabel}>Status:</Text>
          <Text style={styles.moValue}>{mo.originalData?.Status || mo.originalData?.status || 'N/A'}</Text>
        </View>
      </View>
      
      {/* Arrow Icon */}
      <View style={styles.arrowContainer}>
        <Ionicons name="chevron-forward" size={24} color={mo.borderColor} />
      </View>
    </TouchableOpacity>
  );

  const renderEmptyComponent = () => {
    if (error && !isLoading) {
      return (
        <View style={styles.errorState}>
          <Ionicons name="alert-circle-outline" size={64} color="#ef4444" />
          <Text style={styles.errorStateTitle}>Error Loading Data</Text>
          <Text style={styles.errorStateSubtitle}>{error}</Text>
          <TouchableOpacity style={styles.retryButton} onPress={() => loadDownloadedMOs(true)}>
            <Text style={styles.retryButtonText}>Retry</Text>
          </TouchableOpacity>
        </View>
      );
    }

    if (!error && !isLoading) {
      return (
        <View style={styles.emptyState}>
          <Ionicons name="document-outline" size={64} color="#9ca3af" />
          <Text style={styles.emptyStateTitle}>
            {selectedFilter === 'completed' ? 'No Completed Data Available' : 'No MO\'s Found'}
          </Text>
          <Text style={styles.emptyStateSubtitle}>
            {selectedFilter === 'completed' 
              ? 'Completed data indicator is not yet implemented' 
              : searchQuery 
                ? 'Try adjusting your search terms' 
                : 'New MO\'s will appear here automatically when assigned'
            }
          </Text>
          <TouchableOpacity style={styles.refreshButton} onPress={handleRefresh}>
            <Ionicons name="refresh" size={20} color="#3b82f6" />
            <Text style={styles.refreshButtonText}>Refresh</Text>
          </TouchableOpacity>
        </View>
      );
    }

    return <View style={{ height: 40 }} />;
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#ffffff" translucent />

      {/* Header */}
      <AppHeader
        title="MO LIST"
        onBackPress={onBackPress}
        showBackButton={true}
        showMenuButton={false}
      />
      
      {/* Loading Overlay - only show on first load */}
      {isLoading && !hasLoaded && <LoadingOverlay message="Loading MO's..." />}
      
      {/* Download Monitor */}
      <DownloadMonitor 
        visible={showDownloadMonitor}
        onClose={() => setShowDownloadMonitor(false)}
      />
      
      <FlatList
        data={filteredMOList}
        keyExtractor={(item) => String(item.id)}
        renderItem={renderMOItem}
        ListHeaderComponent={renderListHeader}
        ListEmptyComponent={renderEmptyComponent}
        ListFooterComponent={<View style={styles.bottomSpacer} />}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        refreshing={refreshing}
        onRefresh={handleRefresh}
        extraData={selectedItems}
      />

      {/* Floating Action Button - Download Monitor (subtle) */}
      <TouchableOpacity 
        style={styles.fab} 
        onPress={() => setShowDownloadMonitor(true)}
      >
        {downloadStats.downloading > 0 ? (
          <ActivityIndicator size="small" color="#ffffff" />
        ) : (
          <Ionicons name="cloud-download-outline" size={24} color="#ffffff" />
        )}
        {(downloadStats.pending > 0 || downloadStats.failed > 0) && (
          <View style={styles.fabBadge}>
            <Text style={styles.fabBadgeText}>
              {downloadStats.pending + downloadStats.failed}
            </Text>
          </View>
        )}
      </TouchableOpacity>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#ffffff',
  },
  
  // Header
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 16,
    backgroundColor: '#ffffff',
    borderBottomWidth: 1,
    borderBottomColor: '#e5e7eb',
  },
  backButton: {
    padding: 8,
  },
  headerCenter: {
    alignItems: 'center',
    flex: 1,
  },
  appTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#000000',
  },
  headerRight: {
    width: 40,
  },
  
  listContent: {
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 80,
  },
  
  // Search Container
  searchContainer: {
    marginBottom: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchBar: {
    backgroundColor: '#f3f4f6',
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  searchInput: {
    flex: 1,
    marginLeft: 8,
    fontSize: 14,
    color: '#1f2937',
  },
  filterIcon: {
    padding: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  
  // Legends
  legendsContainer: {
    marginBottom: 16,
    padding: 12,
    borderRadius: 6,
  },
  legendsTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#374151',
    marginBottom: 10,
  },
  legendItems: {
    marginBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 20,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  legendCircle: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2,
    marginRight: 6,
  },
  legendText: {
    fontSize: 13,
    color: '#374151',
  },
  selectAllContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  selectAllText: {
    fontSize: 13,
    color: '#374151',
    marginLeft: 6,
  },
  
  // MO Card
  moCard: {
    backgroundColor: '#ffffff',
    borderRadius: 6,
    marginBottom: 10,
    borderLeftWidth: 3,
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 1,
  },
  
  // Radio Button
  radioButtonContainer: {
    marginRight: 10,
  },
  radioButton: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioButtonSelected: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
    backgroundColor: '#3b82f6',
  },
  
  // MO Content
  moContent: {
    flex: 1,
  },
  moRow: {
    flexDirection: 'row',
    marginBottom: 3,
  },
  moLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: '#6b7280',
    width: 90,
  },
  moValue: {
    fontSize: 11,
    color: '#374151',
    flex: 1,
  },
  
  // Arrow Container
  arrowContainer: {
    marginLeft: 10,
  },
  
  // Empty State
  emptyState: {
    alignItems: 'center',
    paddingVertical: 40,
  },
  emptyStateTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#6b7280',
    marginTop: 16,
    marginBottom: 8,
  },
  emptyStateSubtitle: {
    fontSize: 14,
    color: '#9ca3af',
    textAlign: 'center',
    paddingHorizontal: 20,
    marginBottom: 20,
  },
  
  // Error State
  errorState: {
    alignItems: 'center',
    paddingVertical: 40,
  },
  errorStateTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#ef4444',
    marginTop: 16,
    marginBottom: 8,
  },
  errorStateSubtitle: {
    fontSize: 14,
    color: '#9ca3af',
    textAlign: 'center',
    paddingHorizontal: 20,
    marginBottom: 20,
  },
  
  // Retry Button
  retryButton: {
    backgroundColor: '#ef4444',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 8,
  },
  retryButtonText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '600',
  },
  
  // Refresh Button
  refreshButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f3f4f6',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 8,
    gap: 8,
  },
  refreshButtonText: {
    color: '#3b82f6',
    fontSize: 16,
    fontWeight: '600',
  },
  
  // Bottom Spacer
  bottomSpacer: {
    height: 80, // Space for FAB
  },
  
  // Floating Action Button
  fab: {
    position: 'absolute',
    bottom: 20,
    right: 20,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#3b82f6',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  
  // FAB Badge (subtle notification dot)
  fabBadge: {
    position: 'absolute',
    top: -2,
    right: -2,
    backgroundColor: '#ef4444',
    borderRadius: 10,
    minWidth: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    borderWidth: 2,
    borderColor: '#ffffff',
  },
  fabBadgeText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '700',
  },
});
