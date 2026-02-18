import React, { useState, useEffect } from 'react';
import { StyleSheet, Text, View, TouchableOpacity, Image, ScrollView, SafeAreaView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import AuthService from './services/AuthService';

export default function CustomDrawer({ onNavigate, onClose, currentScreen }) {
  const [userName, setUserName] = useState('User');
  const [userRole, setUserRole] = useState('Field Investigator');
  const [userEmpId, setUserEmpId] = useState('');
  const [userStatus, setUserStatus] = useState(1);

  const insets = useSafeAreaInsets();

  // Safety check for navigation
  if (!onNavigate) {
    return (
      <SafeAreaView style={[styles.container, { paddingBottom: insets.bottom }]}>
        <Text style={styles.errorText}>Navigation not available</Text>
      </SafeAreaView>
    );
  }

  // Load user data on mount
  useEffect(() => {
    loadUserData();
  }, []);

  const loadUserData = async () => {
    try {
      const userData = await AuthService.getUserData();
      if (userData) {
        // Show only first name in sidebar for compact display
        const name = userData.firstName
          ? userData.firstName
          : (userData.fullName ? (userData.fullName.split(' ')[0] || userData.fullName) : (userData.username || 'User'));
        setUserName(name);
        setUserEmpId(userData.empId || '');
        setUserStatus(userData.status !== undefined ? userData.status : 1);
        console.log('CustomDrawer - User data loaded:', { name, empId: userData.empId, status: userData.status });
      }
    } catch (error) {
      console.error('CustomDrawer - Error loading user data:', error);
    }
  };

  // Simple menu items without descriptive text
  const menuItems = [
    {
      id: 'dashboard',
      title: 'Dashboard',
      icon: 'home-outline',
      screen: 'dashboard',
      isActive: currentScreen === 'dashboard'
    },
    {
      id: 'searchCustomerLocation',
      title: 'Search Customer Location',
      icon: 'map-outline',
      screen: 'searchCustomerLocation',
      isActive: currentScreen === 'searchCustomerLocation'
    },
    // {
    //   id: 'profile',
    //   title: 'Profile',
    //   icon: 'person-outline',
    //   screen: 'profile',
    //   isActive: currentScreen === 'profile'
    // },
    {
      id: 'moList',
      title: 'MO List',
      icon: 'list-outline',
      screen: 'moList',
      isActive: currentScreen === 'moList'
    },
    {
      id: 'settings',
      title: 'Settings',
      icon: 'settings-outline',
      screen: 'settings',
      isActive: currentScreen === 'settings'
    }
  ];

  const handleNavigation = (screenName) => {
    try {
      if (onNavigate) {
        onNavigate(screenName);
      }
    } catch (error) {
      console.log('Navigation error:', error);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Header with User Info and Close Button */}
      <View style={styles.header}>
        <View style={styles.userInfoCard}>
          <View style={styles.userAvatar}>
            <Image
              source={require('./assets/images/logo-hdcwd-1.png')}
              style={styles.avatarImage}
              resizeMode="contain"
            />
          </View>
          <View style={styles.userDetails}>
            <Text style={styles.userName}>{userName}</Text>
            <Text style={styles.userRole}>{userRole}</Text>
            {userEmpId && (
              <Text style={styles.userEmpId}>ID: {userEmpId}</Text>
            )}
            <View style={styles.statusContainer}>
              <View style={[styles.statusDot, userStatus !== 1 && styles.statusDotInactive]} />
              <Text style={[styles.userStatus, userStatus !== 1 && styles.userStatusInactive]}>
                {userStatus === 1 ? 'Active' : 'Inactive'}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.headerTop}>
          <TouchableOpacity style={styles.closeButton} onPress={onClose}>
            <Ionicons name="menu" size={24} color="#6683F5" />
          </TouchableOpacity>
        </View>
      </View>

      {/* Navigation Menu (wrapped in a flex container to allow footer pinned below) */}
      <View style={{ flex: 1 }}>
        <ScrollView
          style={styles.menuContainer}
          contentContainerStyle={{ paddingBottom: 16, flexGrow: 1 }}
          showsVerticalScrollIndicator={false}
        >
          {menuItems.map((item) => (
            <TouchableOpacity
              key={item.id}
              style={[styles.menuItem, item.isActive && styles.menuItemActive]}
              onPress={() => handleNavigation(item.screen)}
              activeOpacity={0.7}
            >
              <View style={[styles.menuIcon, item.isActive && styles.menuIconActive]}>
                <Ionicons
                  name={item.icon}
                  size={22}
                  color={item.isActive ? '#ffffff' : '#6683F5'}
                />
              </View>
              <Text style={[styles.menuTitle, item.isActive && styles.menuTitleActive]}>
                {item.title}
              </Text>
              {item.isActive && (
                <View style={styles.activeIndicator} />
              )}
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {/* Simple Footer */}
      <View style={[styles.footer, { paddingBottom: insets.bottom || 12 }]}>
        <Text style={styles.footerCopyright}>© DCWD 2021</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#ffffff',
    paddingTop: 0, // Remove top padding to maximize space
    borderTopRightRadius: 16, // Match parent rounded corners
    borderBottomRightRadius: 16, // Match parent rounded corners
    overflow: 'hidden', // Ensure content respects rounded corners
  },

  // Header
  header: {
    paddingTop: 8, // Further reduced padding
    paddingBottom: 12, // Further reduced padding
    borderBottomWidth: 1,
    borderBottomColor: '#f3f4f6',
    position: 'relative',
  },

  // User Info Card - Now at the top
  userInfoCard: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16, // Reduced from 20
    paddingVertical: 12, // Reduced from 16
    marginHorizontal: 12, // Reduced from 16
    backgroundColor: '#f8fafc',
    borderRadius: 12, // Reduced from 16
    borderWidth: 1,
    borderColor: '#e5e7eb',
  },
  userAvatar: {
    width: 40, // Reduced from 50
    height: 40, // Reduced from 50
    borderRadius: 20, // Reduced from 25
    backgroundColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12, // Reduced from 16
    borderWidth: 2,
    borderColor: '#6683F5',
  },
  avatarImage: {
    width: 24, // Reduced from 30
    height: 24, // Reduced from 30
  },
  userDetails: {
    flex: 1,
  },
  userName: {
    fontSize: 14, // Reduced from 16
    fontWeight: '700',
    color: '#1f2937',
    marginBottom: 2,
  },
  userRole: {
    fontSize: 12, // Reduced from 14
    color: '#6b7280',
    marginBottom: 2,
  },
  userEmpId: {
    fontSize: 11,
    color: '#9ca3af',
    marginBottom: 4,
    fontWeight: '500',
  },
  statusContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#10b981',
    marginRight: 6,
  },
  statusDotInactive: {
    backgroundColor: '#ef4444',
  },
  userStatus: {
    fontSize: 12,
    color: '#10b981',
    fontWeight: '600',
  },
  userStatusInactive: {
    color: '#ef4444',
  },

  // Close Button - Now with menu icon
  headerTop: {
    position: 'absolute',
    top: 10, // Reduced to maximize space
    right: 20,
  },
  closeButton: {
    padding: 8,
    borderRadius: 20,
    backgroundColor: '#f3f4f6',
  },

  // Menu Container
  menuContainer: {
    flex: 1,
    paddingTop: 8, // Further reduced padding
  },

  // Menu Item
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16, // Reduced horizontal padding
    paddingVertical: 10, // Reduced vertical padding
    marginHorizontal: 12, // Reduced horizontal margin
    marginBottom: 4, // Reduced bottom margin
    borderRadius: 12, // Smaller border radius
    position: 'relative',
  },
  menuItemActive: {
    backgroundColor: '#6683F5',
    shadowColor: '#6683F5',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 6,
  },
  menuIcon: {
    width: 36, // Reduced from 44
    height: 36, // Reduced from 44
    borderRadius: 18, // Reduced from 22
    backgroundColor: '#f3f4f6',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12, // Reduced from 16
  },
  menuIconActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
  },
  menuTitle: {
    fontSize: 14, // Reduced from 16
    fontWeight: '600',
    color: '#1f2937',
    flex: 1,
  },
  menuTitleActive: {
    color: '#ffffff',
  },
  activeIndicator: {
    position: 'absolute',
    right: 16,
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#ffffff',
  },

  // Footer
  footer: {
    paddingHorizontal: 16, // Reduced from 20
    paddingBottom: 12, // Reduced from 16
    alignItems: 'center',
  },

  // Footer Copyright
  footerCopyright: {
    fontSize: 12,
    color: '#9ca3af',
    textAlign: 'center',
    fontWeight: '500',
  },

  // Error Text
  errorText: {
    fontSize: 16,
    color: '#ef4444',
    textAlign: 'center',
    padding: 20,
  },
});
