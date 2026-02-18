import React, { useState, useEffect, useRef } from 'react';
import { StyleSheet, Text, View, SafeAreaView, StatusBar, TouchableOpacity, ScrollView, Image, Platform, Alert, ActivityIndicator, Modal } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { observer } from 'mobx-react-lite';
import * as FileSystem from 'expo-file-system/legacy';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import AppHeader from './components/AppHeader';
import { SkeletonCard, SkeletonList } from './components/SkeletonLoader';
import LogoutLoadingPage from './components/LogoutLoadingPage';
import AuthService from './services/AuthService';
import ApiService from './services/ApiService';
import MapStore from './stores/MapStore';
import GisCustomerInterceptor from './services/gisCustomerInterceptor';

const MAP_URL = 'https://davao-water.gov.ph/dcwdApps/mobileApps/reactMap/davroad.zip';

const Dashboard = observer(({ onNavigate, onMenuPress, onLogout, transitionComplete = true, screenReady = true }) => {
  const insets = useSafeAreaInsets();
  const headerPaddingTop = Math.max(insets.top, Platform.OS === 'android' ? StatusBar.currentHeight || 0 : 0) + 12;

  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [currentTime, setCurrentTime] = useState(new Date());
  const [userName, setUserName] = useState('User');
  const [ticketCount, setTicketCount] = useState(0);
  const [isDownloadingCustomers, setIsDownloadingCustomers] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [downloadedRecords, setDownloadedRecords] = useState(0);

  // Initialize on mount
  useEffect(() => {
    loadUserName();
    loadTicketCount();
    checkCustomerDownloadStatus();

    const initializeData = async () => {
      try {
        await new Promise(resolve => setTimeout(resolve, 500));

        // Initialize offline map download if not already done
        if (!MapStore.isReady && !MapStore.isDownloading) {
          console.log('[Dashboard] Initializing offline map download...');
          MapStore.initializeMap(MAP_URL, () => { });
        }
      } catch (error) {
        console.log('[Dashboard] Error initializing data:', error);
      }
    };

    initializeData();
  }, []);

  const checkCustomerDownloadStatus = async () => {
    try {
      const lastDate = await GisCustomerInterceptor.getLastDownloadDate();
      const today = new Date().toDateString();

      if (!lastDate) {
        handleDownloadCustomers();
      } else if (lastDate !== today) {
        Alert.alert(
          'Update Customer Database',
          'Your customer database is outdated. Would you like to download the latest data now?',
          [
            { text: 'Later', style: 'cancel' },
            { text: 'Download Now', onPress: handleDownloadCustomers }
          ]
        );
      }
    } catch (error) {
      console.error('Error checking download status:', error);
    }
  };

  const handleDownloadCustomers = async () => {
    try {
      setIsDownloadingCustomers(true);
      setDownloadProgress(0);
      setDownloadedRecords(0);

      await GisCustomerInterceptor.initialize();
      const result = await GisCustomerInterceptor.downloadAndSaveCustomers((completed, total, records) => {
        const progress = total > 0 ? Math.round((completed / total) * 100) : 0;
        setDownloadProgress(progress);
        setDownloadedRecords(records);
      });

      if (result.success) {
        Alert.alert('Success', 'Customer database updated successfully.');
      } else {
        Alert.alert('Download Failed', 'Could not update customer database.');
      }
    } catch (error) {
      console.error('Download error:', error);
      Alert.alert('Error', 'An error occurred during download.');
    } finally {
      setIsDownloadingCustomers(false);
    }
  };

  const loadUserName = async () => {
    try {
      const userData = await AuthService.getUserData();
      if (userData) {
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

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date());
    }, 1000);

    return () => clearInterval(timer);
  }, []);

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
    hours = hours ? hours : 12;

    const formattedMinutes = minutes < 10 ? '0' + minutes : minutes;
    const formattedSeconds = seconds < 10 ? '0' + seconds : seconds;

    return `Today is ${month} ${day}, ${year} - ${hours}:${formattedMinutes}:${formattedSeconds} ${ampm}`;
  };

  const handleLogout = () => {
    setShowLogoutModal(true);
  };

  const confirmLogout = async () => {
    setShowLogoutModal(false);
    setIsLoggingOut(true);

    try {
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

            {/* Tickets Card */}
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

      {/* Customer Download Progress Modal */}
      <Modal
        animationType="fade"
        transparent={true}
        visible={isDownloadingCustomers}
        onRequestClose={() => { }}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContainer}>
            <View style={styles.modalHeader}>
              <ActivityIndicator size="small" color="#3b82f6" style={{ marginRight: 10 }} />
              <Text style={styles.modalTitle}>Downloading Data</Text>
            </View>
            <Text style={styles.modalMessage}>
              Updating customer database...
            </Text>

            <View style={styles.progressContainer}>
              <View style={styles.progressBar}>
                <View style={[styles.progressFill, { width: `${downloadProgress}%` }]} />
              </View>
              <Text style={styles.progressText}>{downloadProgress}% ({downloadedRecords} records)</Text>
            </View>
          </View>
        </View>
      </Modal>

      {/* Logout Loading Page */}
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

  mainContent: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 20,
  },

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
  progressContainer: {
    width: '100%',
    marginTop: 10,
    marginBottom: 5,
  },
  progressBar: {
    height: 6,
    backgroundColor: '#e5e7eb',
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#3b82f6',
  },
  progressText: {
    fontSize: 12,
    color: '#6b7280',
    marginTop: 8,
    textAlign: 'center',
    fontWeight: '500',
  },
});
