import React, { useState, useEffect, useMemo, useRef } from 'react';
import { StyleSheet, Text, View, SafeAreaView, StatusBar, TouchableOpacity, ScrollView, Image, Platform, Alert, ActivityIndicator, Modal } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import * as Location from 'expo-location';
import { observer } from 'mobx-react-lite';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import * as Notifications from 'expo-notifications';
import AppHeader from './components/AppHeader';
import { SkeletonCard, SkeletonList } from './components/SkeletonLoader';
import LogoutLoadingPage from './components/LogoutLoadingPage';
import AuthService from './services/AuthService';
import ApiService from './services/ApiService';
import GisCustomerStore from './stores/GisCustomerStore';
import MapStore from './stores/MapStore';
import { checkCustomerDataIntegrity, resumeCustomerDownload, preCacheCustomers } from './services/gisCustomerInterceptor';

const MAP_URL = 'https://davao-water.gov.ph/dcwdApps/mobileApps/reactMap/davroad.zip';

const Dashboard = observer(({ onNavigate, onMenuPress, onLogout, transitionComplete = true, screenReady = true }) => {
  const insets = useSafeAreaInsets();
  const headerPaddingTop = Math.max(insets.top, Platform.OS === 'android' ? StatusBar.currentHeight || 0 : 0) + 12; // 12 for visual breathing space

  const customerStore = useRef(new GisCustomerStore()).current;

  const [location, setLocation] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [currentTime, setCurrentTime] = useState(new Date());
  const [userName, setUserName] = useState('User');
  const [ticketCount, setTicketCount] = useState(0);
  const [showCustomerDownloadModal, setShowCustomerDownloadModal] = useState(false);
  const [region, setRegion] = useState({
    latitude: 7.1907, // Davao City coordinates
    longitude: 125.4553,
    latitudeDelta: 0.01,
    longitudeDelta: 0.01,
  });

  const showNotification = async (title, body) => {
    try {
      await Notifications.scheduleNotificationAsync({
        content: {
          title,
          body,
        },
        trigger: null, // Show immediately
      });
    } catch (error) {
      console.log('Notification not shown:', error.message);
    }
  };

  // Load user data on mount
  useEffect(() => {
    loadUserName();
    loadTicketCount();
    // Check customer data status and initialize offline map on mount
    const initializeData = async () => {
      try {
        // Small delay to ensure auth is fully loaded
        await new Promise(resolve => setTimeout(resolve, 500));

        // Check customer data regardless of userData
        customerStore.checkCustomerDataStatus();
        await checkForNewCustomers();

        // Initialize offline map download if not already downloaded
        if (!MapStore.isReady && !MapStore.isDownloading) {
          console.log('[Dashboard] Initializing offline map download...');
          MapStore.initializeMap(MAP_URL, showNotification);
        }
      } catch (error) {
        console.log('[Dashboard] Error initializing data:', error);
      }
    };

    initializeData();
  }, []);

  const loadUserName = async () => {
    try {
      const userData = await AuthService.getUserData();
      if (userData) {
        // Use only the first name for greeting
        const name = userData.firstName ||
          userData.fullName?.split(' ')[0] ||
          userData.username ||
          'User';
        setUserName(name);
        console.log('Dashboard - User first name loaded:', name);
      }
    } catch (error) {
      console.error('Dashboard - Error loading user name:', error);
    }
  };

  const loadTicketCount = async () => {
    try {
      const result = await ApiService.getAssignedDispatch();
      if (result.success && result.data) {
        setTicketCount(result.data.length);
        console.log('Dashboard - Ticket count loaded:', result.data.length);
      } else {
        setTicketCount(0);
      }
    } catch (error) {
      console.error('Dashboard - Error loading ticket count:', error);
      setTicketCount(0);
    }
  };

  // Update time every second
  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date());
    }, 1000); // Update every second

    return () => clearInterval(timer);
  }, []);

  // Get appropriate greeting based on time
  const getGreeting = () => {
    const hour = currentTime.getHours();
    if (hour < 12) {
      return 'Good Morning';
    } else if (hour < 17) {
      return 'Good Afternoon';
    } else {
      return 'Good Evening';
    }
  };

  // Format date and time
  const getFormattedDateTime = () => {
    const months = [
      'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
      'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
    ];

    const month = months[currentTime.getMonth()];
    const day = currentTime.getDate();
    const year = currentTime.getFullYear();

    let hours = currentTime.getHours();
    const minutes = currentTime.getMinutes();
    const seconds = currentTime.getSeconds();
    const ampm = hours >= 12 ? 'PM' : 'AM';

    hours = hours % 12;
    hours = hours ? hours : 12; // the hour '0' should be '12'

    const formattedMinutes = minutes < 10 ? '0' + minutes : minutes;
    const formattedSeconds = seconds < 10 ? '0' + seconds : seconds;

    return `Today is ${month} ${day}, ${year} - ${hours}:${formattedMinutes}:${formattedSeconds} ${ampm}`;
  };

  useEffect(() => {
    (async () => {
      let { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setErrorMsg('Permission to access location was denied');
        return;
      }

      let currentLocation = await Location.getCurrentPositionAsync({});
      if (currentLocation) {
        setLocation(currentLocation);
        setRegion({
          latitude: currentLocation.coords.latitude,
          longitude: currentLocation.coords.longitude,
          latitudeDelta: 0.01,
          longitudeDelta: 0.01,
        });
      }
    })();
  }, []);

  const onMapPress = (event) => {
    const { latitude, longitude } = event.nativeEvent.coordinate;
    setRegion({
      latitude,
      longitude,
      latitudeDelta: 0.01,
      longitudeDelta: 0.01,
    });
  };

  // Generate Leaflet map HTML
  const generateMapHTML = () => {
    return `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
          <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
          <style>
            body { margin: 0; padding: 0; }
            #map { width: 100%; height: 100vh; }
            .leaflet-control-attribution { display: none !important; }
            .leaflet-attribution-flag { display: none !important; }
          </style>
        </head>
        <body>
          <div id="map"></div>
          <script>
            var map = L.map('map', {
              attributionControl: false
            }).setView([${region.latitude}, ${region.longitude}], 15);
            
            L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
              attribution: '',
              maxZoom: 19
            }).addTo(map);

            ${location ? `
              var marker = L.marker([${location.coords.latitude}, ${location.coords.longitude}])
                .addTo(map)
                .bindPopup('Your Location')
                .openPopup();
            ` : ''}

            // Handle map clicks
            map.on('click', function(e) {
              window.ReactNativeWebView.postMessage(JSON.stringify({
                type: 'mapPress',
                latitude: e.latlng.lat,
                longitude: e.latlng.lng
              }));
            });
          </script>
        </body>
      </html>
    `;
  };

  // Memoize the map component to prevent unnecessary re-renders
  const memoizedMapView = useMemo(() => (
    <WebView
      style={styles.map}
      source={{ html: generateMapHTML() }}
      onMessage={(event) => {
        try {
          const data = JSON.parse(event.nativeEvent.data);
          if (data.type === 'mapPress') {
            onMapPress({
              nativeEvent: {
                coordinate: {
                  latitude: data.latitude,
                  longitude: data.longitude
                }
              }
            });
          }
        } catch (error) {
          console.log('Error parsing map message:', error);
        }
      }}
      javaScriptEnabled={true}
      domStorageEnabled={true}
      startInLoadingState={true}
      scalesPageToFit={true}
    />
  ), [region, location]);

  const handleLogout = () => {
    setShowLogoutModal(true);
  };

  const confirmLogout = async () => {
    setShowLogoutModal(false);
    setIsLoggingOut(true);

    try {
      // Show loading state for proper logout process
      await new Promise(resolve => setTimeout(resolve, 1500));

      if (onLogout) {
        onLogout();
      } else {
        onNavigate('login');
      }
    } catch (error) {
      console.error('Logout error:', error);
      setIsLoggingOut(false);
    }
  };

  const cancelLogout = () => {
    setShowLogoutModal(false);
    setIsLoggingOut(false);
  };

  // Check for new customers and prompt download
  const checkForNewCustomers = async () => {
    try {
      console.log('[Dashboard] Starting checkForNewCustomers...');

      // Verify user is authenticated before checking customer data
      const token = await AuthService.getToken();
      console.log('[Dashboard] Token found:', !!token);

      if (!token) {
        console.log('[Dashboard] No authentication token found, skipping customer data check');
        return;
      }

      // First check data integrity - if incomplete, prompt to continue download
      const integrityCheck = await checkCustomerDataIntegrity();
      console.log('[Dashboard] Customer data integrity check:', integrityCheck);

      if (!integrityCheck.complete) {
        console.log(`[Dashboard] ⚠️ Customer data incomplete - ${integrityCheck.loadedRecords || 0} records downloaded`);
        // Show alert to inform user about incomplete data and offer to continue download
        Alert.alert(
          'Customer Data Incomplete',
          `Download was interrupted. ${integrityCheck.loadedRecords || 0} records downloaded so far. Would you like to continue downloading the remaining data?`,
          [
            {
              text: 'Later',
              style: 'cancel',
              onPress: () => console.log('[Dashboard] User chose to download later')
            },
            {
              text: 'Continue Download',
              onPress: () => {
                console.log('[Dashboard] Continuing download of customer data...');
                // Show download prompt which will trigger resume
                customerStore.setShowDownloadPrompt(true);
                customerStore.setResumeDownload(true);
              }
            }
          ]
        );
        return;
      }

      // Check if download was completed successfully
      const manifest = await AsyncStorage.getItem('allCustomers_manifest');
      const cachedCount = await AsyncStorage.getItem('allCustomers_count');

      console.log('[Dashboard] Manifest found:', !!manifest);
      console.log('[Dashboard] Cached count found:', !!cachedCount);

      if (manifest && cachedCount) {
        const manifestData = JSON.parse(manifest);
        console.log('[Dashboard] Manifest status:', manifestData.status);

        // Only skip if download was completed successfully
        if (manifestData.status === 'complete') {
          console.log('[Dashboard] Customer data already downloaded:', cachedCount, 'records');
          return;
        }
      }

      console.log('[Dashboard] No complete customer download found - showing prompt');
      customerStore.setShowDownloadPrompt(true);
      setShowCustomerDownloadModal(true);
      console.log('[Dashboard] setShowDownloadPrompt called, showDownloadPrompt is now:', customerStore.showDownloadPrompt);
    } catch (error) {
      console.log('[Dashboard] Error checking for new customers:', error?.message || error);
      console.log('[Dashboard] Error stack:', error);
      // Don't show error to user - silently fail for customer data check
    }
  };

  // Handle download customers (supports both fresh download and resume)
  const handleDownloadCustomers = async () => {
    try {
      // Verify authentication before starting download
      const token = await AuthService.getToken();
      if (!token) {
        Alert.alert('Authentication Required', 'Please log in first before downloading customer data.');
        customerStore.setShowDownloadPrompt(false);
        return;
      }

      customerStore.setIsDownloading(true);
      customerStore.setDownloadProgress(0);
      customerStore.setDownloadedRecords(0);

      // Check if we should resume an incomplete download
      if (customerStore.resumeDownload) {
        console.log('[Dashboard] Resuming incomplete download...');
        await resumeCustomerDownload((progress) => {
          const percentage = typeof progress === 'object' ? progress.percentage : progress;
          const current = typeof progress === 'object' ? progress.current : 0;
          customerStore.setDownloadProgress(percentage || 0);
          customerStore.setDownloadedRecords(current || 0);
        });
        customerStore.setResumeDownload(false); // Reset flag
      } else {
        // Fresh download
        await preCacheCustomers((progress) => {
          const percentage = typeof progress === 'object' ? progress.percentage : progress;
          const current = typeof progress === 'object' ? progress.current : 0;
          customerStore.setDownloadProgress(percentage || 0);
          customerStore.setDownloadedRecords(current || 0);
        });
      }

      customerStore.setDownloadComplete(true);
      customerStore.setIsDownloading(false);
      customerStore.setDownloadProgress(100);

      setTimeout(() => {
        customerStore.setShowDownloadPrompt(false);
        customerStore.setDownloadComplete(false);
        customerStore.setNewCustomersAvailable(false);
        customerStore.setResumeDownload(false);
        customerStore.setDownloadedRecords(0);
      }, 2000);
    } catch (error) {
      console.log('[Dashboard] Error downloading customers:', error?.message || error);
      const errorMsg = error?.message || 'Failed to download customer data. Please try again.';
      Alert.alert('Download Failed', errorMsg);
      customerStore.setIsDownloading(false);
      customerStore.setResumeDownload(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#ffffff" translucent />

      {/* Header */}
      <AppHeader
        title="DCWD Leak Repair"
        onMenuPress={onMenuPress}
        rightButton={
          <TouchableOpacity style={styles.logoutButton} onPress={handleLogout}>
            <Ionicons name="log-out-outline" size={24} color="#ef4444" />
          </TouchableOpacity>
        }
      />

      {/* Main Content */}
      <ScrollView style={styles.mainContent} showsVerticalScrollIndicator={false}>
        {!screenReady ? (
          <SkeletonList count={4} style={styles.skeletonContainer} />
        ) : (
          <>
            {/* Greeting Card */}
            <View style={styles.greetingCard}>
              <View style={styles.greetingText}>
                <Text style={styles.greetingTitle}>{getGreeting()}, {userName}!</Text>
                <Text style={styles.greetingSubtitle}>{getFormattedDateTime()}</Text>
              </View>
              <View style={styles.weatherIcon}>
                <Ionicons name="partly-sunny" size={32} color="#ffffff" />
              </View>
            </View>

            {/* Search and Map Card */}
            <View style={styles.searchMapCard}>
              {/* Real Map */}
              <View style={styles.mapContainer}>
                {transitionComplete ? memoizedMapView : (
                  <View style={[styles.map, styles.mapPlaceholder]}>
                    <ActivityIndicator size="large" color="#6683F5" />
                  </View>
                )}
              </View>

              {/* Search Bar Overlay */}
              <View style={styles.searchBarOverlay}>
                <View style={styles.searchBar}>
                  <Ionicons name="search" size={18} color="#9CA3AF" />
                  <Text style={styles.searchText}>Search</Text>
                </View>
                <Text style={styles.searchDescription}>
                  You can search for Account Number, Name, Meter Number, Address and more.
                </Text>
              </View>

              {/* Location Permission Error */}
              {errorMsg && (
                <View style={styles.errorOverlay}>
                  <Text style={styles.errorText}>{errorMsg}</Text>
                  <TouchableOpacity
                    style={styles.retryButton}
                    onPress={() => {
                      setErrorMsg(null);
                      // Retry getting location
                      (async () => {
                        let { status } = await Location.requestForegroundPermissionsAsync();
                        if (status === 'granted') {
                          let currentLocation = await Location.getCurrentPositionAsync({});
                          if (currentLocation) {
                            setLocation(currentLocation);
                            setRegion({
                              latitude: currentLocation.coords.latitude,
                              longitude: currentLocation.coords.longitude,
                              latitudeDelta: 0.01,
                              longitudeDelta: 0.01,
                            });
                          }
                        }
                      })();
                    }}
                  >
                    <Text style={styles.retryButtonText}>Retry</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>

            {/* Tickets Card - Now Clickable */}
            <TouchableOpacity
              style={styles.ticketsCard}
              onPress={() => onNavigate('moList')}
              activeOpacity={0.8}
            >
              <View style={styles.ticketsText}>
                <Text style={styles.ticketsTitle}>Total Number of Tickets for Repair</Text>
              </View>
              <View style={styles.ticketsCount}>
                <Text style={styles.countNumber}>{ticketCount}</Text>
              </View>
            </TouchableOpacity>
          </>
        )}
      </ScrollView>

      {/* Footer */}
      <View style={styles.footer}>
        <Text style={styles.footerOrg}>© DAVAO CITY WATER DISTRICT 2021</Text>
        <Text style={styles.footerVersion}>ver. 2.5.10</Text>
      </View>

      {/* Logout Confirmation Modal */}
      {showLogoutModal && (
        <View style={styles.modalOverlay}>
          <View style={styles.modalContainer}>
            <View style={styles.modalHeader}>
              <Ionicons name="log-out-outline" size={24} color="#ef4444" />
              <Text style={styles.modalTitle}>Logout?</Text>
            </View>
            <Text style={styles.modalMessage}>
              Are you sure you want to logout?
            </Text>

            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={styles.cancelButton}
                onPress={cancelLogout}
              >
                <Text style={styles.cancelButtonText}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.confirmButton}
                onPress={confirmLogout}
              >
                <Text style={styles.confirmButtonText}>Logout</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      )}

      {/* Customer Download Prompt Modal */}
      <Modal
        animationType="fade"
        transparent={true}
        visible={showCustomerDownloadModal || customerStore.showDownloadPrompt}
        onRequestClose={() => {
          setShowCustomerDownloadModal(false);
          !customerStore.isDownloading && customerStore.setShowDownloadPrompt(false);
        }}
      >
        <View style={styles.downloadModalOverlay}>
          <View style={styles.downloadModalContainer}>
            {/* Modal Header */}
            <View style={styles.downloadModalHeader}>
              <View style={styles.downloadIconContainer}>
                <Ionicons
                  name={customerStore.downloadComplete ? "checkmark-circle" : "cloud-download"}
                  size={48}
                  color={customerStore.downloadComplete ? "#4CAF50" : "#1e5a8e"}
                />
              </View>
              <Text style={styles.downloadModalTitle}>
                {customerStore.downloadComplete ? "Download Complete!" : "New Customer Data Available"}
              </Text>
              <Text style={styles.downloadModalSubtitle}>
                {customerStore.downloadComplete
                  ? "Customer data has been updated successfully"
                  : "Updated customer data is available for download"}
              </Text>
            </View>

            {/* Progress Bar */}
            {customerStore.isDownloading && (
              <View style={styles.downloadProgressContainer}>
                <View style={styles.downloadProgressBar}>
                  <View style={[styles.downloadProgressFill, { width: `${customerStore.downloadProgress}%` }]} />
                </View>
                <Text style={styles.downloadProgressText}>
                  {customerStore.downloadedRecords > 0
                    ? `${customerStore.downloadedRecords.toLocaleString()} records`
                    : 'Starting...'}
                </Text>
              </View>
            )}

            {/* Action Buttons */}
            {!customerStore.downloadComplete && (
              <View style={styles.downloadModalButtons}>
                <TouchableOpacity
                  style={[styles.downloadModalButton, styles.downloadCancelButton]}
                  onPress={() => {
                    customerStore.setShowDownloadPrompt(false);
                    setShowCustomerDownloadModal(false);
                  }}
                  disabled={customerStore.isDownloading}
                >
                  <Text style={styles.downloadCancelButtonText}>
                    {customerStore.isDownloading ? "Downloading..." : "Later"}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.downloadModalButton, styles.downloadConfirmButton]}
                  onPress={handleDownloadCustomers}
                  disabled={customerStore.isDownloading}
                >
                  {customerStore.isDownloading ? (
                    <ActivityIndicator size="small" color="#fff" />
                  ) : (
                    <Text style={styles.downloadConfirmButtonText}>Download Now</Text>
                  )}
                </TouchableOpacity>
              </View>
            )}
          </View>
        </View>
      </Modal>

      {/* Dedicated Logout Loading Page */}
      <LogoutLoadingPage visible={isLoggingOut} />
    </SafeAreaView>
  );
});

export default Dashboard;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8fafc',
  },
  skeletonContainer: {
    padding: 16,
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
  menuButton: {
    padding: 8,
  },
  headerCenter: {
    alignItems: 'center',
    flex: 1,
  },
  appTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#000000',
  },
  logoutButton: {
    padding: 8,
  },

  // Main Content
  mainContent: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 20,
  },

  // Greeting Card
  greetingCard: {
    backgroundColor: '#6683F5',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },


  greetingText: {
    flex: 1,
  },
  greetingTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#ffffff',
    marginBottom: 6,
  },
  greetingSubtitle: {
    fontSize: 14,
    color: '#ffffff',
    opacity: 0.9,
  },
  weatherIcon: {
    padding: 6,
  },

  // Search and Map Card
  searchMapCard: {
    backgroundColor: '#f3f4f6',
    borderRadius: 12,
    padding: 0,
    marginBottom: 16,
    height: 200,
    position: 'relative',
    overflow: 'hidden',
  },
  mapContainer: {
    flex: 1,
    position: 'relative',
  },
  map: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  mapPlaceholder: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  mapOverlay: {
    position: 'absolute',
    top: 12,
    left: 12,
    right: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    borderRadius: 6,
    padding: 8,
    zIndex: 3,
  },
  mapInfo: {
    fontSize: 10,
    color: '#374151',
    fontWeight: '500',
    marginBottom: 2,
    textAlign: 'center',
  },

  // Error Overlay
  errorOverlay: {
    position: 'absolute',
    top: '50%',
    left: 20,
    right: 20,
    backgroundColor: 'rgba(239, 68, 68, 0.9)',
    borderRadius: 6,
    padding: 12,
    alignItems: 'center',
    zIndex: 4,
    transform: [{ translateY: -30 }],
  },
  errorText: {
    fontSize: 12,
    color: '#ffffff',
    fontWeight: '600',
    marginBottom: 8,
    textAlign: 'center',
  },
  retryButton: {
    backgroundColor: '#ffffff',
    borderRadius: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  retryButtonText: {
    fontSize: 12,
    color: '#ef4444',
    fontWeight: '600',
  },

  // Search Bar Overlay
  searchBarOverlay: {
    position: 'absolute',
    bottom: 12,
    left: 12,
    right: 12,
  },
  searchBar: {
    backgroundColor: '#ffffff',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 6,
    elevation: 3,
  },
  searchText: {
    fontSize: 16,
    color: '#9CA3AF',
    marginLeft: 10,
    fontWeight: '500',
  },
  searchDescription: {
    fontSize: 12, // Increased from 10 for better visibility
    color: '#374151', // Darker color for better contrast
    textAlign: 'center',
    fontWeight: '500', // Added font weight for better visibility
    backgroundColor: 'rgba(255, 255, 255, 0.9)', // Semi-transparent background
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    marginTop: 4,
  },

  // Tickets Card
  ticketsCard: {
    backgroundColor: '#7A92F7',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  ticketsText: {
    flex: 1,
  },
  ticketsTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#ffffff',
    lineHeight: 20,
  },
  ticketsCount: {
    backgroundColor: '#ffffff',
    borderRadius: 40,
    width: 50,
    height: 50,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countNumber: {
    fontSize: 20,
    fontWeight: '700',
    color: '#7A92F7',
  },

  // Footer
  footer: {
    alignItems: 'center',
    marginBottom: 24,
    paddingTop: 16,
  },
  footerOrg: {
    fontSize: 12,
    fontWeight: '600',
    color: '#6C6C6C',
    letterSpacing: 0.5,
    textAlign: 'center',
  },
  footerVersion: {
    fontSize: 12,
    color: '#6C6C6C',
    marginTop: 4,
    textAlign: 'center',
  },

  // Modal Styles
  modalOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 1000,
  },
  modalContainer: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 20,
    marginHorizontal: 20,
    width: 300,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 8,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#1f2937',
    marginLeft: 8,
  },
  modalMessage: {
    fontSize: 16,
    color: '#6b7280',
    marginBottom: 20,
    lineHeight: 22,
  },
  modalButtons: {
    flexDirection: 'row',
    gap: 12,
  },
  cancelButton: {
    flex: 1,
    backgroundColor: '#f3f4f6',
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#e5e7eb',
  },
  cancelButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#374151',
  },
  confirmButton: {
    flex: 1,
    backgroundColor: '#ef4444',
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#ffffff',
  },

  // Customer Download Modal Styles
  downloadModalOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 999,
  },
  downloadModalContainer: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 24,
    marginHorizontal: 20,
    width: '85%',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 10,
  },
  downloadModalHeader: {
    alignItems: 'center',
    marginBottom: 20,
  },
  downloadIconContainer: {
    marginBottom: 12,
  },
  downloadModalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#1f2937',
    marginBottom: 6,
    textAlign: 'center',
  },
  downloadModalSubtitle: {
    fontSize: 14,
    color: '#6b7280',
    textAlign: 'center',
    lineHeight: 20,
  },
  downloadProgressContainer: {
    marginVertical: 16,
  },
  downloadProgressBar: {
    height: 8,
    backgroundColor: '#e5e7eb',
    borderRadius: 4,
    overflow: 'hidden',
    marginBottom: 8,
  },
  downloadProgressFill: {
    height: '100%',
    backgroundColor: '#1e5a8e',
    borderRadius: 4,
  },
  downloadProgressText: {
    fontSize: 12,
    color: '#6b7280',
    textAlign: 'center',
    fontWeight: '500',
  },
  downloadModalButtons: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 20,
  },
  downloadModalButton: {
    flex: 1,
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  downloadCancelButton: {
    backgroundColor: '#f3f4f6',
    borderColor: '#e5e7eb',
    borderWidth: 1,
  },
  downloadCancelButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#6b7280',
  },
  downloadConfirmButton: {
    backgroundColor: '#1e5a8e',
  },
  downloadConfirmButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#ffffff',
  },
});
