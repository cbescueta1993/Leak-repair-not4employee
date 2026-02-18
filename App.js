import React, { useState, useRef, useEffect } from 'react';
import { View, StyleSheet, Animated, Dimensions, Platform, StatusBar, ActivityIndicator, Easing, Text, Alert } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { PanGestureHandler, State, GestureHandlerRootView } from 'react-native-gesture-handler';
import * as Haptics from 'expo-haptics';
import SplashScreen from './SplashScreen';
import Login from './Login';
import Dashboard from './Dashboard';
import Profile from './Profile';
import Settings from './Settings';
import MOList from './MOList';
import InvestigationReport from './InvestigationReport';
import SearchCustomerLocation from './SearchCustomerLocation';
import CustomDrawer from './CustomDrawer';
import AuthService from './services/AuthService';
import LoadingOverlay from './components/LoadingOverlay';

const { width } = Dimensions.get('window');

function AppContent() {
  const [currentScreen, setCurrentScreen] = useState('splash');
  const [showSplash, setShowSplash] = useState(true);
  const [sidebarVisible, setSidebarVisible] = useState(false);
  const [sidebarAnimation] = useState(new Animated.Value(-width));
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [previousScreen, setPreviousScreen] = useState(null);
  const [transitionComplete, setTransitionComplete] = useState(true);
  const [screenReady, setScreenReady] = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [selectedMOData, setSelectedMOData] = useState(null); // Store selected MO data
  const pendingNavigation = useRef(null); // queue navigation if pressed during transition

  // Enhanced screen transition animations
  const screenOpacity = useRef(new Animated.Value(1)).current;
  const screenTranslateX = useRef(new Animated.Value(0)).current;
  const screenScale = useRef(new Animated.Value(1)).current;

  // Performance optimization: Preload screens
  const screenCache = useRef({});

  // Navigation history for back button functionality
  const navigationHistory = useRef(['splash']);

  // Reset navigation history when transitioning from splash to main app
  const resetNavigationHistory = (initialScreen) => {
    navigationHistory.current = [initialScreen];
  };

  // Gesture handling
  const gestureRef = useRef();
  const translateX = useRef(new Animated.Value(0)).current;
  const lastGestureX = useRef(0);

  const insets = useSafeAreaInsets();
  const statusBarHeight = Platform.OS === 'ios' ? insets.top : StatusBar.currentHeight || 0;

  // Authentication functions
  const checkAuthenticationStatus = async () => {
    try {
      const authenticated = await AuthService.isAuthenticated();
      setIsAuthenticated(authenticated);

      if (authenticated) {
        // User is authenticated, reset history and go to dashboard
        resetNavigationHistory('dashboard');
        requestAnimateToScreen('dashboard');
      } else {
        // User is not authenticated, reset history and go to login
        resetNavigationHistory('login');
        requestAnimateToScreen('login');
      }
    } catch (error) {
      console.error('Error checking authentication:', error);
      resetNavigationHistory('login');
      requestAnimateToScreen('login');
    } finally {
      setIsCheckingAuth(false);
    }
  };

  const handleLogout = async () => {
    try {
      await AuthService.logout();
      setIsAuthenticated(false);
      resetNavigationHistory('login');
      requestAnimateToScreen('login');
      closeSidebar();
    } catch (error) {
      console.error('Error during logout:', error);
    }
  };

  // Initialize screen animations
  useEffect(() => {
    screenOpacity.setValue(1);
    screenTranslateX.setValue(0);
    screenScale.setValue(1);
  }, []);

  // Check authentication status on app start (but don't interfere with splash)
  useEffect(() => {
    // Only check auth after splash is complete
    if (!showSplash) {
      checkAuthenticationStatus();
    }
  }, [showSplash]);

  // Token expiration check - TEMPORARILY DISABLED FOR DEBUGGING
  useEffect(() => {
    if (isAuthenticated) {
      const checkTokenExpiration = async () => {
        const timeUntilExpiration = await AuthService.getTimeUntilExpiration();
        console.log('App.js - Token expiration check - timeUntilExpiration:', timeUntilExpiration);

        // If token expires in less than 5 minutes, show warning
        if (timeUntilExpiration < 5 * 60 * 1000 && timeUntilExpiration > 0) {
          Alert.alert(
            'Session Expiring Soon',
            'Your session will expire in a few minutes. Please save your work.',
            [{ text: 'OK' }]
          );
        }

        // TEMPORARILY DISABLED: If token is expired, logout
        // if (timeUntilExpiration <= 0) {
        //   console.log('App.js - Token expired, triggering logout');
        //   handleLogout();
        // }
        console.log('App.js - Token expiration check completed, logout disabled for debugging');
      };

      // Check every minute
      const interval = setInterval(checkTokenExpiration, 60000);

      // Initial check
      checkTokenExpiration();

      return () => clearInterval(interval);
    }
  }, [isAuthenticated]);

  // Prevent unnecessary re-renders during transitions
  const shouldRenderScreen = !isTransitioning;

  // Enhanced transition types
  const TRANSITION_TYPES = {
    FADE: 'fade',
    SLIDE: 'slide',
    SCALE: 'scale',
    SLIDE_UP: 'slideUp'
  };

  // Get transition type based on screen
  const getTransitionType = (fromScreen, toScreen) => {
    // Use fade for splash transitions
    if (fromScreen === 'splash') return TRANSITION_TYPES.FADE;
    // Use slide for all other transitions for consistency
    return TRANSITION_TYPES.SLIDE;
  };

  const handleSplashComplete = () => {
    setShowSplash(false);
    // Always wait for splash to complete before checking auth
    if (isAuthenticated) {
      // Reset navigation history and go to dashboard
      resetNavigationHistory('dashboard');
      requestAnimateToScreen('dashboard');
    } else {
      // Reset navigation history and go to login
      resetNavigationHistory('login');
      requestAnimateToScreen('login');
    }
  };

  const handleLogin = () => {
    setIsAuthenticated(true);
    resetNavigationHistory('dashboard');
    requestAnimateToScreen('dashboard');
  };

  const animateToScreen = (screen, transitionType = null, isBack = false) => {
    if (isTransitioning || currentScreen === screen) return;

    // Add haptic feedback for better UX (with error handling)
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch (error) {
      // Haptic feedback not available on this device
      console.log('Haptic feedback not available:', error);
    }

    setIsTransitioning(true);
    setTransitionComplete(false);
    setScreenReady(false);
    setPreviousScreen(currentScreen);

    // Determine transition type
    const type = transitionType || getTransitionType(currentScreen, screen);

    // Update navigation history
    if (isBack) {
      if (navigationHistory.current.length > 1) {
        navigationHistory.current.pop();
      }
    } else {
      navigationHistory.current.push(screen);
    }

    // Preload the target screen for instant rendering
    preloadScreen(screen);

    // Execute transition based on type
    switch (type) {
      case TRANSITION_TYPES.FADE:
        executeFadeTransition(screen);
        break;
      case TRANSITION_TYPES.SLIDE:
        executeSlideTransition(screen);
        break;
      case TRANSITION_TYPES.SCALE:
        executeScaleTransition(screen);
        break;
      case TRANSITION_TYPES.SLIDE_UP:
        executeSlideUpTransition(screen);
        break;
      default:
        executeSlideTransition(screen);
    }
  };

  // Wrapper to queue navigation if a transition is in progress
  const requestAnimateToScreen = (screen, transitionType = null, isBack = false) => {
    if (isTransitioning) {
      pendingNavigation.current = { screen, transitionType, isBack };
      return;
    }
    animateToScreen(screen, transitionType, isBack);
  };

  // Preload screen for instant transitions
  const preloadScreen = (screen) => {
    if (!screenCache.current[screen]) {
      // Pre-render the screen component
      screenCache.current[screen] = true;

      // Preload critical screens after login
      if (currentScreen === 'login' && screen === 'dashboard') {
        // Preload commonly accessed screens
        setTimeout(() => {
          screenCache.current['profile'] = true;
          screenCache.current['settings'] = true;
          screenCache.current['moList'] = true;
        }, 1000);
      }
    }
  };

  // Lazy load screens for better performance
  const getScreenComponent = (screen) => {
    if (!screenCache.current[screen]) {
      // Load screen on demand
      screenCache.current[screen] = true;
    }
    return screen;
  };

  // Fade transition - Quick and smooth
  const executeFadeTransition = (screen) => {
    Animated.sequence([
      Animated.timing(screenOpacity, {
        toValue: 0,
        duration: 150,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      }),
      Animated.timing(screenOpacity, {
        toValue: 1,
        duration: 150,
        easing: Easing.in(Easing.ease),
        useNativeDriver: true,
      })
    ]).start(() => {
      setCurrentScreen(screen);
      completeTransition();
    });
  };

  // Slide transition - Fast and fluid like iOS
  const executeSlideTransition = (screen) => {
    const slideDistance = width;

    // Slide out current screen
    Animated.parallel([
      Animated.timing(screenTranslateX, {
        toValue: -slideDistance * 0.3,
        duration: 250,
        easing: Easing.bezier(0.25, 0.1, 0.25, 1),
        useNativeDriver: true,
      }),
      Animated.timing(screenOpacity, {
        toValue: 0,
        duration: 250,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      })
    ]).start(() => {
      setCurrentScreen(screen);
      screenTranslateX.setValue(slideDistance * 0.3);
      screenOpacity.setValue(0);

      // Slide in new screen
      Animated.parallel([
        Animated.timing(screenTranslateX, {
          toValue: 0,
          duration: 250,
          easing: Easing.bezier(0.25, 0.1, 0.25, 1),
          useNativeDriver: true,
        }),
        Animated.timing(screenOpacity, {
          toValue: 1,
          duration: 250,
          easing: Easing.in(Easing.ease),
          useNativeDriver: true,
        })
      ]).start(() => {
        completeTransition();
      });
    });
  };

  // Scale transition - Smooth zoom effect
  const executeScaleTransition = (screen) => {
    Animated.parallel([
      Animated.timing(screenScale, {
        toValue: 0.95,
        duration: 150,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      }),
      Animated.timing(screenOpacity, {
        toValue: 0,
        duration: 150,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      })
    ]).start(() => {
      setCurrentScreen(screen);
      screenScale.setValue(1.05);
      screenOpacity.setValue(0);

      Animated.parallel([
        Animated.timing(screenScale, {
          toValue: 1,
          duration: 150,
          easing: Easing.in(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(screenOpacity, {
          toValue: 1,
          duration: 150,
          easing: Easing.in(Easing.ease),
          useNativeDriver: true,
        })
      ]).start(() => {
        completeTransition();
      });
    });
  };

  // Slide up transition - Not used but kept for compatibility
  const executeSlideUpTransition = (screen) => {
    executeSlideTransition(screen); // Use standard slide transition
  };

  // Complete transition - Faster ready state
  const completeTransition = () => {
    setIsTransitioning(false);
    setTimeout(() => {
      setScreenReady(true);
      setTransitionComplete(true);
      // Execute any queued navigation
      if (pendingNavigation.current) {
        const { screen, transitionType, isBack } = pendingNavigation.current;
        pendingNavigation.current = null;
        animateToScreen(screen, transitionType, isBack);
      }
    }, 50); // Reduced from 100ms to 50ms for faster feel
  };

  const navigateTo = (screen, data = null) => {
    // Store MO data if provided
    if (data && screen === 'investigationReport') {
      setSelectedMOData(data);
    }
    requestAnimateToScreen(screen);
    closeSidebar();
  };

  // Back navigation functionality
  const goBack = () => {
    if (navigationHistory.current.length > 1) {
      const prevIndex = navigationHistory.current.length - 2;
      const previousScreenName = navigationHistory.current[prevIndex];
      requestAnimateToScreen(previousScreenName, TRANSITION_TYPES.SLIDE, true);
    }
  };

  // Gesture handler for swipe navigation
  const onGestureEvent = Animated.event(
    [{ nativeEvent: { translationX: translateX } }],
    { useNativeDriver: true }
  );

  const onHandlerStateChange = (event) => {
    if (event.nativeEvent.state === State.END) {
      const { translationX, velocityX } = event.nativeEvent;

      // Only allow swipe navigation on specific screens and with stricter conditions
      const allowSwipeNavigation = currentScreen === 'dashboard' || currentScreen === 'profile' || currentScreen === 'settings' || currentScreen === 'searchCustomerLocation';

      if (!allowSwipeNavigation) {
        // Reset position if swipe navigation not allowed on this screen
        Animated.spring(translateX, {
          toValue: 0,
          useNativeDriver: true,
        }).start();
        return;
      }

      // Stricter conditions for swipe navigation
      const shouldNavigate = Math.abs(translationX) > width * 0.4 && Math.abs(velocityX) > 800;

      if (shouldNavigate && translationX > 0) {
        // Swipe right - go back (only if there's a previous screen)
        if (navigationHistory.current.length > 1) {
          goBack();
          try {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          } catch (error) {
            console.log('Haptic feedback not available:', error);
          }
        } else {
          // Reset position if no previous screen
          Animated.spring(translateX, {
            toValue: 0,
            useNativeDriver: true,
          }).start();
        }
      } else {
        // Reset position
        Animated.spring(translateX, {
          toValue: 0,
          useNativeDriver: true,
        }).start();
      }
    }
  };

  const openSidebar = () => {
    setSidebarVisible(true);
    Animated.timing(sidebarAnimation, {
      toValue: 0,
      duration: 200,
      useNativeDriver: false,
    }).start();
  };

  const closeSidebar = () => {
    Animated.timing(sidebarAnimation, {
      toValue: -width,
      duration: 100, // Even faster close animation
      useNativeDriver: false,
    }).start(() => {
      setSidebarVisible(false);
    });
  };

  const renderScreen = () => {
    // Show loading screen while checking authentication
    if (isCheckingAuth && currentScreen !== 'splash') {
      return (
        <View style={styles.loadingContainer}>
          <LoadingOverlay
            visible={true}
            type="auth"
            message="Checking authentication..."
          />
        </View>
      );
    }

    switch (currentScreen) {
      case 'splash':
        return <SplashScreen onAnimationComplete={handleSplashComplete} />;
      case 'login':
        return <Login onLogin={handleLogin} />;
      case 'dashboard':
        return <Dashboard onNavigate={navigateTo} onMenuPress={openSidebar} onBackPress={goBack} onLogout={handleLogout} transitionComplete={transitionComplete} screenReady={screenReady} />;
      case 'profile':
        return <Profile onNavigate={navigateTo} onMenuPress={openSidebar} onBackPress={goBack} screenReady={screenReady} />;
      case 'settings':
        return <Settings onNavigate={navigateTo} onMenuPress={openSidebar} onBackPress={goBack} screenReady={screenReady} />;
      case 'searchCustomerLocation':
        return <SearchCustomerLocation onMenuPress={openSidebar} />;
      case 'moList':
        return <MOList onNavigate={navigateTo} onMenuPress={goBack} onBackPress={goBack} screenReady={screenReady} />;
      case 'investigationReport':
        return <InvestigationReport onNavigate={navigateTo} onMenuPress={goBack} onBackPress={goBack} transitionComplete={transitionComplete} screenReady={screenReady} moData={selectedMOData} />;
      default:
        return <Login onLogin={handleLogin} />;
    }
  };

  // Disable gesture handler on screens where it might interfere
  const shouldEnableGesture = currentScreen !== 'login' && currentScreen !== 'splash' && currentScreen !== 'investigationReport' && currentScreen !== 'searchCustomerLocation';

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <PanGestureHandler
        ref={gestureRef}
        onGestureEvent={shouldEnableGesture ? onGestureEvent : undefined}
        onHandlerStateChange={shouldEnableGesture ? onHandlerStateChange : undefined}
        activeOffsetX={20}
        activeOffsetY={[-10, 10]}
        enabled={shouldEnableGesture}
      >
        <Animated.View
          style={[
            styles.screenContainer,
            {
              opacity: screenOpacity,
              transform: [
                { translateX: Animated.add(screenTranslateX, translateX) },
                { scale: screenScale }
              ]
            }
          ]}
        >
          {renderScreen()}
        </Animated.View>
      </PanGestureHandler>

      {/* Enhanced Loading Overlay with better animation */}
      {isTransitioning && (
        <Animated.View pointerEvents="none" style={styles.loadingOverlay}>
          <ActivityIndicator size="large" color="#6683F5" />
        </Animated.View>
      )}

      {/* Custom Sidebar */}
      {sidebarVisible && (
        <View style={styles.sidebarOverlay}>
          <Animated.View
            style={[
              styles.sidebar,
              {
                transform: [{ translateX: sidebarAnimation }],
                top: statusBarHeight, // Position below status bar
                height: Dimensions.get('window').height - statusBarHeight // Adjust height properly
              }
            ]}
          >
            <CustomDrawer
              onNavigate={navigateTo}
              onClose={closeSidebar}
              currentScreen={currentScreen}
            />
          </Animated.View>

          {/* Close button overlay for better UX */}
          <View
            style={[styles.closeOverlay, { left: width * 0.8 }]}
            onTouchEnd={closeSidebar}
          />
        </View>
      )}
    </GestureHandlerRootView>
  );
}

function App() {
  return (
    <SafeAreaProvider>
      <AppContent />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  screenContainer: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: '#ffffff',
  },
  loadingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.3)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 999,
  },
  sidebarOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    zIndex: 1000,
  },
  sidebar: {
    position: 'absolute',
    left: 0,
    width: width * 0.8,
    backgroundColor: '#ffffff',
    zIndex: 1001,
    borderTopRightRadius: 16, // Balanced radius - not too sharp, not too round
    borderBottomRightRadius: 16, // Balanced radius - not too sharp, not too round
    overflow: 'hidden', // Ensures content respects rounded corners
    shadowColor: '#000000',
    shadowOffset: { width: 4, height: 0 },
    shadowOpacity: 0.25,
    shadowRadius: 20,
    elevation: 10,
  },
  closeOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    zIndex: 1000,
  },
});

export default App;

