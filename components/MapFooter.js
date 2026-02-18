import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { observer } from 'mobx-react-lite';
import MapStore from '../stores/MapStore';

const OFFLINE_MAP_KEY = '@offline_map_enabled';

const MapFooter = observer(({ customerCount }) => {
    const [isOnline, setIsOnline] = useState(true);
    const [useOfflineMap, setUseOfflineMap] = useState(false);
    const [isReady, setIsReady] = useState(false);

    // Check network status and offline map preference
    useEffect(() => {
        let mounted = true;

        const checkStatus = async () => {
            try {
                // Check network status
                const netState = await NetInfo.fetch();
                const online = netState.isConnected && netState.isInternetReachable !== false;

                // Check offline map preference from AsyncStorage
                const offlineMapPref = await AsyncStorage.getItem(OFFLINE_MAP_KEY);
                const shouldUseOffline = offlineMapPref === 'true';

                if (mounted) {
                    setIsOnline(online);
                    setUseOfflineMap(shouldUseOffline);
                    setIsReady(true);

                    console.log(`[MapFooter] Network: ${online ? 'Online' : 'Offline'}`);
                    console.log(`[MapFooter] Offline map preference: ${shouldUseOffline ? 'Enabled' : 'Disabled'}`);
                    console.log(`[MapFooter] MapStore ready: ${MapStore.isReady}`);
                    console.log(`[MapFooter] MapStore path: ${MapStore.mapTilesPath || 'N/A'}`);
                }
            } catch (error) {
                console.warn('[MapFooter] Error checking status:', error);
                if (mounted) {
                    setIsOnline(true); // Assume online on error
                    setUseOfflineMap(false);
                    setIsReady(true);
                }
            }
        };

        checkStatus();

        // Listen for network changes
        const unsubscribe = NetInfo.addEventListener((state) => {
            const online = state.isConnected && state.isInternetReachable !== false;
            if (mounted) {
                setIsOnline(online);
                console.log(`[MapFooter] Network changed: ${online ? 'Online' : 'Offline'}`);
            }
        });

        return () => {
            mounted = false;
            unsubscribe();
        };
    }, [useOfflineMap]);

    const isUsingOfflineTiles = useOfflineMap && MapStore.isReady && MapStore.mapTilesPath;

    const getIndicatorStyle = () => {
        if (isUsingOfflineTiles) {
            return { backgroundColor: '#7c3aed' };
        }
        if (isOnline) {
            return { backgroundColor: '#10b981' };
        }
        return { backgroundColor: '#f59e0b' };
    };

    const getIndicatorText = () => {
        if (isUsingOfflineTiles) {
            return 'Offline Map 📦';
        }
        if (isOnline) {
            return 'Online 🌐';
        }
        return 'Offline Mode ◐';
    };

    return (
        <>
            <View style={[styles.offlineIndicator, getIndicatorStyle()]}>
                <Text style={styles.indicatorText}>{getIndicatorText()}</Text>
            </View>
            {customerCount > 0 && (
                <View style={styles.customerCountView}>
                    <Text style={styles.customerCountText}>
                        {customerCount.toLocaleString()} customers available
                    </Text>
                </View>
            )}
        </>
    );
});

const styles = StyleSheet.create({
    offlineIndicator: {
        position: 'absolute',
        bottom: 10,
        left: 10,
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: 16,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.2,
        shadowRadius: 8,
        elevation: 5,
        zIndex: 1001,
    },
    indicatorText: {
        color: 'white',
        fontSize: 12,
        fontWeight: 'bold',
    },
    customerCountView: {
        position: 'absolute',
        bottom: 50,
        left: 10,
        zIndex: 1001,
        backgroundColor: 'rgba(255, 255, 255, 0.9)',
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: 6,
    },
    customerCountText: {
        fontSize: 11,
        color: '#374151',
        fontWeight: '600',
    },
});

export default MapFooter;