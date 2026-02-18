import React, { useEffect, useRef } from 'react';
import { View, Animated, StyleSheet } from 'react-native';

export default function SkeletonLoader({ 
  width = '100%', 
  height = 20, 
  borderRadius = 4,
  style = {},
  animationDuration = 1000 
}) {
  const animatedValue = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(animatedValue, {
          toValue: 1,
          duration: animationDuration,
          useNativeDriver: true,
        }),
        Animated.timing(animatedValue, {
          toValue: 0,
          duration: animationDuration,
          useNativeDriver: true,
        }),
      ])
    );
    animation.start();

    return () => animation.stop();
  }, [animatedValue, animationDuration]);

  const opacity = animatedValue.interpolate({
    inputRange: [0, 1],
    outputRange: [0.3, 0.7],
  });

  return (
    <Animated.View
      style={[
        styles.skeleton,
        {
          width,
          height,
          borderRadius,
          opacity,
        },
        style,
      ]}
    />
  );
}

// Predefined skeleton components for common use cases
export function SkeletonCard({ style = {} }) {
  return (
    <View style={[styles.cardSkeleton, style]}>
      <SkeletonLoader height={16} width="60%" style={styles.titleSkeleton} />
      <SkeletonLoader height={12} width="40%" style={styles.subtitleSkeleton} />
      <SkeletonLoader height={12} width="80%" style={styles.descriptionSkeleton} />
    </View>
  );
}

export function SkeletonList({ count = 3, style = {} }) {
  return (
    <View style={style}>
      {Array.from({ length: count }).map((_, index) => (
        <SkeletonCard key={index} style={styles.listItemSkeleton} />
      ))}
    </View>
  );
}

export function SkeletonHeader({ style = {} }) {
  return (
    <View style={[styles.headerSkeleton, style]}>
      <SkeletonLoader height={24} width={24} borderRadius={12} />
      <SkeletonLoader height={20} width="50%" />
      <SkeletonLoader height={24} width={24} borderRadius={12} />
    </View>
  );
}

const styles = StyleSheet.create({
  skeleton: {
    backgroundColor: '#E5E7EB',
  },
  cardSkeleton: {
    backgroundColor: '#ffffff',
    padding: 16,
    borderRadius: 8,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  titleSkeleton: {
    marginBottom: 8,
  },
  subtitleSkeleton: {
    marginBottom: 6,
  },
  descriptionSkeleton: {
    marginBottom: 4,
  },
  listItemSkeleton: {
    marginBottom: 8,
  },
  headerSkeleton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#ffffff',
    borderBottomWidth: 1,
    borderBottomColor: '#f3f4f6',
  },
});
