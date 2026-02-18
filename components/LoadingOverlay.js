import React, { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Animated, Dimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

const { width, height } = Dimensions.get('window');

export default function LoadingOverlay({ 
  visible, 
  message = 'Loading...', 
  type = 'default', // 'default', 'login', 'logout', 'auth'
  showIcon = true 
}) {
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.8)).current;
  const rotateAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      // Fade in animation
      Animated.parallel([
        Animated.timing(fadeAnim, {
          toValue: 1,
          duration: 300,
          useNativeDriver: true,
        }),
        Animated.spring(scaleAnim, {
          toValue: 1,
          tension: 50,
          friction: 7,
          useNativeDriver: true,
        })
      ]).start();

      // Continuous rotation for loading icon
      const rotationAnimation = Animated.loop(
        Animated.timing(rotateAnim, {
          toValue: 1,
          duration: 1000,
          useNativeDriver: true,
        })
      );
      rotationAnimation.start();

      return () => {
        rotationAnimation.stop();
      };
    } else {
      // Fade out animation
      Animated.parallel([
        Animated.timing(fadeAnim, {
          toValue: 0,
          duration: 200,
          useNativeDriver: true,
        }),
        Animated.timing(scaleAnim, {
          toValue: 0.8,
          duration: 200,
          useNativeDriver: true,
        })
      ]).start();
    }
  }, [visible]);

  if (!visible) return null;

  const getLoadingConfig = () => {
    switch (type) {
      case 'login':
        return {
          icon: 'log-in-outline',
          color: '#1e3a8a',
          backgroundColor: 'rgba(255, 255, 255, 0.95)',
          message: message || 'Logging in...'
        };
      case 'logout':
        return {
          icon: 'log-out-outline',
          color: '#1e3a8a',
          backgroundColor: 'rgba(255, 255, 255, 0.95)',
          message: message || 'Logging out...'
        };
      case 'auth':
        return {
          icon: 'shield-checkmark-outline',
          color: '#1e3a8a',
          backgroundColor: 'rgba(255, 255, 255, 0.95)',
          message: message || 'Checking authentication...'
        };
      default:
        return {
          icon: 'refresh-outline',
          color: '#1e3a8a',
          backgroundColor: 'rgba(255, 255, 255, 0.95)',
          message: message || 'Loading...'
        };
    }
  };

  const config = getLoadingConfig();
  const rotate = rotateAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  return (
    <Animated.View 
      style={[
        styles.overlay,
        { 
          opacity: fadeAnim,
          backgroundColor: config.backgroundColor
        }
      ]}
    >
      <Animated.View 
        style={[
          styles.container,
          { 
            transform: [
              { scale: scaleAnim }
            ]
          }
        ]}
      >
        {showIcon && (
          <Animated.View 
            style={[
              styles.iconContainer,
              { 
                transform: [{ rotate }],
                backgroundColor: config.color + '15'
              }
            ]}
          >
            <Ionicons 
              name={config.icon} 
              size={32} 
              color={config.color} 
            />
          </Animated.View>
        )}
        
        <Text style={[styles.message, { color: config.color }]}>
          {config.message}
        </Text>
        
        {/* Loading dots animation */}
        <View style={styles.dotsContainer}>
          {[0, 1, 2].map((index) => (
            <Animated.View
              key={index}
              style={[
                styles.dot,
                { 
                  backgroundColor: config.color,
                  opacity: fadeAnim
                }
              ]}
            />
          ))}
        </View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 9999,
  },
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 30,
    borderRadius: 16,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 8,
    minWidth: 200,
  },
  iconContainer: {
    width: 64,
    height: 64,
    borderRadius: 32,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  message: {
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
    marginBottom: 16,
  },
  dotsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginHorizontal: 2,
  },
});
