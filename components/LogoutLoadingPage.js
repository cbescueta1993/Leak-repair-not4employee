import React from 'react';
import { StyleSheet, Text, View, SafeAreaView, StatusBar, Image, ActivityIndicator } from 'react-native';
import CompanyLogo from './CompanyLogo';

export default function LogoutLoadingPage({ visible }) {
  if (!visible) return null;

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#ffffff" />

      {/* Main Content */}
      <View style={styles.mainContent}>
        {/* Logo */}
        <View style={styles.logoWrapper}>
          <CompanyLogo
            withText={true}
            logoSize={100}
            text="LOGGING OUT"
          />
        </View>

        {/* Loading Indicator */}
        <View style={styles.loadingContainer}>
          <View style={styles.loadingWrapper}>
            <ActivityIndicator
              size="large"
              color="#ef4444"
              style={styles.loadingIndicator}
            />
            <View style={styles.loadingRing}>
              <ActivityIndicator
                size="large"
                color="#f87171"
                style={styles.loadingRingInner}
              />
            </View>
          </View>
          <Text style={styles.loadingText}>Logging out securely...</Text>
        </View>
      </View>

      {/* Wave Footer */}
      <View style={styles.waveContainer}>
        <Image
          source={require('../assets/images/waves-1.png')}
          style={styles.waveImage}
          resizeMode="cover"
        />
        <View style={styles.footerOverlay}>
          <Text style={styles.footerOrg}>© DAVAO CITY WATER DISTRICT 2021</Text>
          <Text style={styles.footerVersion}>ver. 2.5.10</Text>
        </View>
      </View>
    </SafeAreaView>
  );
}

const BRAND_BLUE = '#1e3a8a';

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#ffffff',
    zIndex: 9999,
  },

  // Main content
  mainContent: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingTop: 60,
  },

  // Logo styles
  logoWrapper: {
    alignItems: 'center',
    marginTop: 60,
    marginBottom: 32,
  },
  logo: {
    width: 100,
    height: 100,
  },

  // App title
  appTitle: {
    fontSize: 24,
    fontWeight: '700',
    color: BRAND_BLUE,
    textAlign: 'center',
    letterSpacing: 1,
    marginBottom: 0,
  },

  // Loading Indicator
  loadingContainer: {
    alignItems: 'center',
    marginTop: 40,
    marginBottom: 40,
  },
  loadingWrapper: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    width: 120,
    height: 120,
    marginBottom: 24,
  },
  loadingIndicator: {
    position: 'absolute',
    transform: [{ scale: 2.5 }], // Make it 2.5x bigger
  },
  loadingRing: {
    position: 'absolute',
    width: 100,
    height: 100,
    borderRadius: 50,
    borderWidth: 3,
    borderColor: 'rgba(239, 68, 68, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingRingInner: {
    transform: [{ scale: 1.8 }], // Make inner ring bigger
  },
  loadingText: {
    fontSize: 14,
    color: BRAND_BLUE,
    fontWeight: '500',
    letterSpacing: 0.3,
  },

  // Wave footer
  waveContainer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: '20%',
  },
  waveImage: {
    width: '100%',
    height: '100%',
  },
  footerOverlay: {
    position: 'absolute',
    bottom: 20,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  footerOrg: {
    fontSize: 10,
    fontWeight: '600',
    color: BRAND_BLUE,
    textAlign: 'center',
    marginBottom: 2,
  },
  footerVersion: {
    fontSize: 10,
    color: BRAND_BLUE,
    textAlign: 'center',
  },
});
