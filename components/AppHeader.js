import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform, StatusBar } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export default function AppHeader({ 
  title, 
  onMenuPress, 
  onBackPress, 
  showBackButton = false, 
  showMenuButton = true,
  rightButton = null,
  backgroundColor = '#ffffff',
  textColor = '#1f2937'
}) {
  const insets = useSafeAreaInsets();
  const headerPaddingTop = Math.max(insets.top, Platform.OS === 'android' ? StatusBar.currentHeight || 0 : 0) + 12;

  return (
    <View style={[styles.header, { paddingTop: headerPaddingTop, backgroundColor }]}>
      {/* Left Button */}
      <View style={styles.leftButton}>
        {showBackButton ? (
          <TouchableOpacity style={styles.backButton} onPress={onBackPress} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <Ionicons name="arrow-back" size={24} color="#6683F5" />
          </TouchableOpacity>
        ) : showMenuButton ? (
          <TouchableOpacity style={styles.menuButton} onPress={onMenuPress}>
            <Ionicons name="menu" size={24} color="#6683F5" />
          </TouchableOpacity>
        ) : (
          <View style={styles.placeholder} />
        )}
      </View>

      {/* Center Title */}
      <View style={styles.headerCenter}>
        <Text style={[styles.headerTitle, { color: textColor }]} numberOfLines={1}>
          {title}
        </Text>
      </View>

      {/* Right Button */}
      <View style={styles.rightButton}>
        {rightButton || <View style={styles.placeholder} />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#f3f4f6',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  leftButton: {
    width: 40,
    alignItems: 'flex-start',
  },
  rightButton: {
    width: 40,
    alignItems: 'flex-end',
  },
  headerCenter: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
  },
  backButton: {
    padding: 8,
  },
  menuButton: {
    padding: 8,
  },
  placeholder: {
    width: 40,
    height: 40,
  },
});
