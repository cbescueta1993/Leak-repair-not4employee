import React, { useState, useEffect } from 'react';
import { StyleSheet, Text, View, SafeAreaView, StatusBar, TouchableOpacity, Switch, Platform, Alert, Modal, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ScrollView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { observer } from 'mobx-react-lite';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import * as FileSystem from 'expo-file-system/legacy';
import AppHeader from './components/AppHeader';
import MapStore from './stores/MapStore';
import GisCustomerInterceptor from './services/gisCustomerInterceptor';

const MAP_URL = 'https://davao-water.gov.ph/dcwdApps/mobileApps/reactMap/davroad.zip';
const OFFLINE_MAP_KEY = '@offline_map_enabled';

const Settings = observer(({ onNavigate, onMenuPress }) => {
  const insets = useSafeAreaInsets();
  const headerPaddingTop = Math.max(insets.top, Platform.OS === 'android' ? StatusBar.currentHeight || 0 : 0) + 12;

  const [useOfflineMap, setUseOfflineMap] = useState(false);
  const [logoutModalVisible, setLogoutModalVisible] = useState(false);

  const [isDownloadingCustomers, setIsDownloadingCustomers] = useState(false);
  const [customerFileInfo, setCustomerFileInfo] = useState(null);
  const [customerDownloadProgress, setCustomerDownloadProgress] = useState(0);

  useEffect(() => {
    loadOfflineMapPreference();
    checkDatabaseStatus();
  }, []);

  const checkDatabaseStatus = async () => {
    try {
      await GisCustomerInterceptor.initialize();
      const count = await GisCustomerInterceptor.getCustomerCount();
      setCustomerFileInfo({
        exists: count > 0,
        count: count,
        downloadDate: new Date().toISOString() // Simplified for file based
      });
    } catch (error) {
      console.error('Error checking DB status:', error);
    }
  };

  // Watch for map download completion and auto-enable offline map
  useEffect(() => {
    if (MapStore.isReady && !MapStore.isDownloading && !MapStore.isUnzipping) {
      handleAutoEnableOfflineMap();
    }
  }, [MapStore.isReady, MapStore.isDownloading, MapStore.isUnzipping]);

  const handleAutoEnableOfflineMap = async () => {
    try {
      const currentPreference = await AsyncStorage.getItem(OFFLINE_MAP_KEY);
      if (currentPreference === null || currentPreference === 'false') {
        setUseOfflineMap(true);
        await AsyncStorage.setItem(OFFLINE_MAP_KEY, 'true');
      }
    } catch (error) {
      console.log('Error auto-enabling offline map:', error);
    }
  };

  const loadOfflineMapPreference = async () => {
    try {
      const savedPreference = await AsyncStorage.getItem(OFFLINE_MAP_KEY);
      if (savedPreference !== null) {
        setUseOfflineMap(savedPreference === 'true');
      }
    } catch (error) {
      console.log('Error loading offline map preference:', error);
    }
  };

  const toggleOfflineMap = async (value) => {
    try {
      setUseOfflineMap(value);
      await AsyncStorage.setItem(OFFLINE_MAP_KEY, value.toString());
      console.log('Offline map preference saved:', value);
    } catch (error) {
      console.log('Error saving offline map preference:', error);
      Alert.alert('Error', 'Failed to save settings');
    }
  };

  const handleDownloadMap = async () => {
    Alert.alert(
      'Download Map',
      'This will download the offline map in the background. You can continue using your device.',
      [
        {
          text: 'Cancel',
          style: 'cancel'
        },
        {
          text: 'Download',
          onPress: async () => {
            MapStore.initializeMap(MAP_URL, () => { });
          }
        }
      ]
    );
  };

  const handleClearMap = async () => {
    Alert.alert(
      'Clear Map Data',
      'This will delete all downloaded map files. You will need to download again to use offline maps.',
      [
        {
          text: 'Cancel',
          style: 'cancel'
        },
        {
          text: 'Clear',
          style: 'destructive',
          onPress: async () => {
            await MapStore.clearMapData();
          }
        }
      ]
    );
  };

  const handleDownloadDatabase = async () => {
    Alert.alert(
      'Download Customer Database',
      'This will download customer data into the secure database. Ensure you have a stable internet connection.',
      [
        {
          text: 'Cancel',
          style: 'cancel'
        },
        {
          text: 'Download',
          onPress: async () => {
            try {
              setIsDownloadingCustomers(true);
              setCustomerDownloadProgress(0);

              const result = await GisCustomerInterceptor.downloadAndSaveCustomers((page, totalPages, records) => {
                const progress = Math.round((page / totalPages) * 100);
                setCustomerDownloadProgress(progress);
              });

              setIsDownloadingCustomers(false);

              if (result.success) {
                await checkDatabaseStatus();
                Alert.alert('Success', 'Database updated successfully!');
              } else {
                Alert.alert('Download Failed', result.error || 'Failed to download database.');
              }
            } catch (error) {
              console.error('Error downloading database:', error);
              setIsDownloadingCustomers(false);
              Alert.alert('Download Failed', error?.message || 'Failed to download database.');
            }
          }
        }
      ]
    );
  };

  const handleClearDatabase = async () => {
    Alert.alert(
      'Clear Database',
      'This will delete all customer records from the secure database.',
      [
        {
          text: 'Cancel',
          style: 'cancel'
        },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await GisCustomerInterceptor.clearDatabase();
              // Manually update the state to show the download button immediately
              setCustomerFileInfo({
                exists: false,
                count: 0,
                downloadDate: null,
              });
            } catch (error) {
              console.error('Error clearing customer data:', error);
              Alert.alert('Error', 'Failed to clear database');
            }
          }
        }
      ]
    );
  };

  const handleLogout = () => {
    setLogoutModalVisible(true);
  };

  const confirmLogout = async () => {
    setLogoutModalVisible(false);
    onNavigate('login');
  };

  const cancelLogout = () => {
    setLogoutModalVisible(false);
  };

  const formatDate = (isoString) => {
    if (!isoString) return 'Not Available';
    // If it's just a date string like "Mon Oct 23 2023", return it as is
    return isoString;
  };

  const formatFileSize = (bytes) => {
    if (!bytes) return 'N/A';
    const mb = bytes / (1024 * 1024);
    return `${mb.toFixed(2)} MB`;
  };

  const renderSettingItem = (icon, title, subtitle, rightComponent, onPress) => (
    <TouchableOpacity style={styles.settingItem} onPress={onPress} activeOpacity={0.7}>
      <View style={styles.settingLeft}>
        <View style={styles.settingIcon}>
          <Ionicons name={icon} size={20} color="#6683F5" />
        </View>
        <View style={styles.settingContent}>
          <Text style={styles.settingTitle}>{title}</Text>
          {subtitle && <Text style={styles.settingSubtitle}>{subtitle}</Text>}
        </View>
      </View>
      <View style={styles.settingRight}>
        {rightComponent}
      </View>
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#ffffff" translucent />

      {/* Header */}
      <AppHeader
        title="Settings"
        onMenuPress={onMenuPress}
      />

      {/* Main Content */}
      <ScrollView
        style={styles.mainContent}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        bounces={false}
        overScrollMode="never"
        scrollEventThrottle={16}
        decelerationRate="normal"
        removeClippedSubviews={true}
        nestedScrollEnabled
      >
        {/* Account Settings */}
        <View style={styles.settingsSection}>
          <Text style={styles.sectionTitle}>Account</Text>

          {renderSettingItem(
            'person-outline',
            'Profile',
            null,
            <Ionicons name="chevron-forward" size={20} color="#9ca3af" />,
            () => onNavigate('profile')
          )}
        </View>

        {/* Offline Map Section */}
        <View style={styles.settingsSection}>
          <Text style={styles.sectionTitle}>Offline Map</Text>

          {renderSettingItem(
            'map-outline',
            'Map Status',
            MapStore.isReady ? '✅ Downloaded' : '⬇️ Not Downloaded',
            null,
            null
          )}

          {/* Download Progress */}
          {MapStore.isDownloading && (
            <View style={styles.progressContainer}>
              <View style={styles.progressInfo}>
                <Text style={styles.progressLabel}>{MapStore.statusMessage}</Text>
                <View style={styles.progressBar}>
                  <View
                    style={[
                      styles.progressFill,
                      { width: `${MapStore.downloadProgress}%` }
                    ]}
                  />
                </View>
                <Text style={styles.progressText}>
                  {MapStore.downloadProgress}%
                </Text>
              </View>
            </View>
          )}

          {/* Unzipping Progress */}
          {MapStore.isUnzipping && (
            <View style={styles.progressContainer}>
              <View style={styles.progressInfo}>
                <Text style={styles.progressLabel}>{MapStore.statusMessage}</Text>
              </View>
            </View>
          )}

          {/* Use Offline Map Toggle */}
          {MapStore.isReady && !MapStore.isDownloading && !MapStore.isUnzipping && (
            renderSettingItem(
              'wifi-outline',
              'Use Offline Map',
              useOfflineMap ? 'Using downloaded map tiles' : 'Using online map',
              <Switch
                value={useOfflineMap}
                onValueChange={toggleOfflineMap}
                trackColor={{ false: '#e5e7eb', true: '#6683F5' }}
                thumbColor="#ffffff"
              />,
              null
            )
          )}

          {/* Download Button */}
          <TouchableOpacity
            style={[
              styles.settingItem,
              styles.downloadButtonItem,
              (MapStore.isDownloading || MapStore.isUnzipping) && styles.buttonDisabled
            ]}
            onPress={handleDownloadMap}
            disabled={MapStore.isDownloading || MapStore.isUnzipping}
          >
            <View style={styles.settingLeft}>
              <View style={[styles.settingIcon, styles.downloadIcon]}>
                <Ionicons name="cloud-download-outline" size={20} color="#007AFF" />
              </View>
              <View style={styles.settingContent}>
                <Text style={styles.settingTitle}>
                  {MapStore.isReady ? 'Update Map' : 'Download Map'}
                </Text>
                <Text style={styles.settingSubtitle}>
                  {MapStore.isReady ? 'Re-download latest version' : 'Download for offline use'}
                </Text>
              </View>
            </View>
          </TouchableOpacity>

          {/* Clear Button */}
          <TouchableOpacity
            style={[
              styles.settingItem,
              styles.clearButtonItem,
              (!MapStore.isReady || MapStore.isDownloading || MapStore.isUnzipping) && styles.buttonDisabled
            ]}
            onPress={handleClearMap}
            disabled={!MapStore.isReady || MapStore.isDownloading || MapStore.isUnzipping}
          >
            <View style={styles.settingLeft}>
              <View style={[styles.settingIcon, styles.clearIcon]}>
                <Ionicons name="trash-outline" size={20} color="#FF3B30" />
              </View>
              <View style={styles.settingContent}>
                <Text style={styles.settingTitle}>Clear Map Data</Text>
                <Text style={styles.settingSubtitle}>
                  {MapStore.isReady ? 'Delete downloaded data' : 'No data to clear'}
                </Text>
              </View>
            </View>
          </TouchableOpacity>
        </View>

        {/* Customer Data Section */}
        <View style={styles.settingsSection}>
          <Text style={styles.sectionTitle}>Secure Database</Text>

          <View style={styles.customerDataContent}>
            <View style={styles.rowBetween}>
              <View>
                <Text style={styles.smallLabel}>Status:</Text>
                <Text style={[styles.valueText, customerFileInfo?.exists ? { color: '#10b981' } : { color: '#6b7280' }]}>
                  {customerFileInfo?.exists ? 'Ready' : 'Empty'}
                </Text>
              </View>
              <View>
                <Text style={styles.smallLabel}>Records:</Text>
                <Text style={styles.valueText}>{customerFileInfo?.count || 0}</Text>
              </View>
            </View>

            {customerFileInfo?.exists && (
              <View style={styles.dbInfoRow}>
                <Text style={styles.smallLabel}>Last Downloaded:</Text>
                <Text style={styles.dbInfoText}>{formatDate(customerFileInfo.downloadDate)}</Text>
              </View>
            )}

            <View style={styles.dbActionButtons}>
              {!customerFileInfo?.exists ? (
                <TouchableOpacity
                  style={styles.dbDownloadButton}
                  activeOpacity={0.7}
                  onPress={handleDownloadDatabase}
                  disabled={isDownloadingCustomers}
                >
                  <LinearGradient
                    colors={['#3b82f6', '#2563eb']}
                    style={styles.dbActionGradient}
                  >
                    {isDownloadingCustomers ? (
                      <>
                        <ActivityIndicator size="small" color="#fff" />
                        <Text style={styles.dbActionButtonText}>
                          {`Downloading... ${customerDownloadProgress}%`}
                        </Text>
                      </>
                    ) : (
                      <>
                        <Ionicons name="cloud-download-outline" size={20} color="#fff" />
                        <Text style={styles.dbActionButtonText}>Download Database</Text>
                      </>
                    )}
                  </LinearGradient>
                </TouchableOpacity>
              ) : (
                <>
                  <TouchableOpacity
                    style={[styles.dbSecondaryButton, { flex: 1 }]}
                    activeOpacity={0.7}
                    onPress={handleDownloadDatabase}
                    disabled={isDownloadingCustomers}
                  >
                    {isDownloadingCustomers ? (
                      <>
                        <ActivityIndicator size="small" color="#3b82f6" />
                        <Text style={[styles.dbSecondaryButtonText, { marginLeft: 6 }]}>
                          {`${customerDownloadProgress}%`}
                        </Text>
                      </>
                    ) : (
                      <>
                        <Ionicons name="refresh-outline" size={18} color="#3b82f6" />
                        <Text style={styles.dbSecondaryButtonText}>Update</Text>
                      </>
                    )}
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.dbClearButton}
                    activeOpacity={0.7}
                    onPress={handleClearDatabase}
                    disabled={isDownloadingCustomers}
                  >
                    <LinearGradient
                      colors={['#ef4444', '#dc2626']}
                      style={styles.dbActionGradient}
                    >
                      <Ionicons name="trash-outline" size={18} color="#fff" />
                      <Text style={styles.dbActionButtonText}>Clear</Text>
                    </LinearGradient>
                  </TouchableOpacity>
                </>
              )}
            </View>
          </View>
        </View>

        {/* About */}
        <View style={styles.settingsSection}>
          <Text style={styles.sectionTitle}>About</Text>

          {renderSettingItem(
            'information-circle-outline',
            'App Version',
            null,
            <Text style={styles.versionText}>2.5.10</Text>,
            null
          )}
        </View>

        {/* Logout Button */}
        <TouchableOpacity style={styles.logoutButton} onPress={handleLogout} activeOpacity={0.8}>
          <Ionicons name="log-out-outline" size={20} color="#ef4444" />
          <Text style={styles.logoutText}>Logout</Text>
        </TouchableOpacity>
      </ScrollView>

      {/* Logout Modal */}
      <Modal
        animationType="fade"
        transparent={true}
        visible={logoutModalVisible}
        onRequestClose={cancelLogout}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContainer}>
            {/* Icon */}
            <View style={styles.modalIconContainer}>
              <LinearGradient
                colors={['#ef4444', '#dc2626']}
                style={styles.modalIconGradient}
              >
                <Ionicons name="log-out-outline" size={40} color="#fff" />
              </LinearGradient>
            </View>

            {/* Title */}
            <Text style={styles.modalTitle}>Logout</Text>

            {/* Message */}
            <Text style={styles.modalMessage}>
              Are you sure you want to logout?{'\n'}
              You will need to login again to access the app.
            </Text>

            {/* Buttons */}
            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={cancelLogout}
                activeOpacity={0.7}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.modalConfirmBtn}
                onPress={confirmLogout}
                activeOpacity={0.7}
              >
                <LinearGradient
                  colors={['#ef4444', '#dc2626']}
                  style={styles.modalConfirmGradient}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                >
                  <Text style={styles.modalConfirmText}>Yes, Logout</Text>
                </LinearGradient>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
});

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8fafc',
  },

  // Main Content
  mainContent: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 40,
    flexGrow: 1,
  },

  // Settings Section
  settingsSection: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    marginBottom: 12,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 3,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#374151',
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#f3f4f6',
  },

  // Setting Item
  settingItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#f3f4f6',
  },
  settingLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  settingIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#f3f4f6',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  downloadIcon: {
    backgroundColor: '#DBEAFE',
  },
  clearIcon: {
    backgroundColor: '#FEE2E2',
  },
  settingContent: {
    flex: 1,
  },
  settingTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: '#1f2937',
  },
  settingSubtitle: {
    fontSize: 13,
    color: '#6b7280',
    marginTop: 4,
  },
  settingRight: {
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Progress Container
  progressContainer: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#f3f4f6',
    backgroundColor: '#f9fafb',
  },
  progressInfo: {
    marginVertical: 8,
  },
  progressLabel: {
    fontSize: 13,
    color: '#6b7280',
    marginBottom: 8,
    fontWeight: '500',
  },
  progressBar: {
    height: 6,
    backgroundColor: '#e5e7eb',
    borderRadius: 3,
    overflow: 'hidden',
    marginBottom: 6,
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#6683F5',
  },
  progressText: {
    fontSize: 12,
    color: '#6b7280',
    textAlign: 'right',
    fontWeight: '600',
  },

  // Download/Clear Buttons
  downloadButtonItem: {
    borderBottomWidth: 0,
  },
  clearButtonItem: {
    borderBottomWidth: 0,
  },
  buttonDisabled: {
    opacity: 0.5,
  },

  // Version Text
  versionText: {
    fontSize: 14,
    color: '#6b7280',
    fontWeight: '500',
  },

  // Logout Button
  logoutButton: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 20,
    marginBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 3,
  },
  logoutText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#ef4444',
    marginLeft: 8,
  },

  // Customer Data Styles
  customerDataContent: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  smallLabel: {
    fontSize: 12,
    color: '#6b7280',
    marginBottom: 4,
    fontWeight: '500',
  },
  label: {
    fontSize: 13,
    color: '#6b7280',
    fontWeight: '500',
  },
  valueText: {
    fontSize: 18,
    fontWeight: '700',
    color: '#1f2937',
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '600',
  },

  // SQLite Database Styles
  dbInfoRow: {
    marginBottom: 12,
  },
  dbInfoText: {
    fontSize: 13,
    color: '#1f2937',
    marginTop: 2,
  },
  dbPathText: {
    fontSize: 11,
    color: '#6b7280',
    marginTop: 2,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  dbActionButtons: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 16,
  },
  dbDownloadButton: {
    flex: 1,
    borderRadius: 8,
    overflow: 'hidden',
  },
  dbSecondaryButton: {
    backgroundColor: '#fff',
    borderColor: '#3b82f6',
    borderWidth: 1.5,
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  dbSecondaryButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#3b82f6',
  },
  dbClearButton: {
    borderRadius: 8,
    overflow: 'hidden',
    flex: 1,
  },
  dbActionGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    gap: 8,
  },
  dbActionButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#fff',
  },

  // Offline Queue Styles
  actionsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },
  primaryBtn: {
    backgroundColor: '#1e5a8e',
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#fff',
  },
  outlineBtn: {
    backgroundColor: '#fff',
    borderColor: '#e5e7eb',
    borderWidth: 1,
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  outlineBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#6b7280',
  },

  // Modal Styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContainer: {
    backgroundColor: '#fff',
    borderRadius: 16,
    paddingVertical: 24,
    paddingHorizontal: 20,
    width: '80%',
    alignItems: 'center',
  },
  modalIconContainer: {
    marginBottom: 16,
  },
  modalIconGradient: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#1f2937',
    marginBottom: 12,
  },
  modalMessage: {
    fontSize: 15,
    color: '#6b7280',
    textAlign: 'center',
    marginBottom: 24,
    lineHeight: 22,
  },
  modalButtons: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
  },
  modalCancelBtn: {
    flex: 1,
    backgroundColor: '#f3f4f6',
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#6b7280',
  },
  modalConfirmBtn: {
    flex: 1,
    borderRadius: 8,
    overflow: 'hidden',
  },
  modalConfirmGradient: {
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalConfirmText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#fff',
  },
});

export default Settings;
