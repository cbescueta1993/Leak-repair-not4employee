import React, { useState, useEffect, useRef } from 'react';
// Utility to clear all customer-related AsyncStorage keys
async function clearAllCustomerData() {
    const allKeys = await AsyncStorage.getAllKeys();
    const customerKeys = allKeys.filter(k =>
        k.startsWith('allCustomers_chunk_') ||
        k === 'allCustomers_count' ||
        k === 'allCustomers_chunks' ||
        k === 'allCustomers_manifest'
    );
    if (customerKeys.length > 0) {
        await AsyncStorage.multiRemove(customerKeys);
        console.log(`[clearAllCustomerData] Removed ${customerKeys.length} customer keys.`);
    } else {
        console.log('[clearAllCustomerData] No customer keys to remove.');
    }
}
import { StyleSheet, Text, View, SafeAreaView, StatusBar, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import MapStore from './stores/MapStore';
import LeafletMap from './components/LeafletMap';
import { loadAllCustomers } from './services/customerSearch';
import AppHeader from './components/AppHeader';

const OFFLINE_MAP_KEY = '@offline_map_enabled';

const SearchCustomerLocation = ({ onMenuPress }) => {
    const insets = useSafeAreaInsets();
    const headerPaddingTop = Math.max(insets.top, Platform.OS === 'android' ? StatusBar.currentHeight || 0 : 0) + 12;

    const [location, setLocation] = useState(null);
    const [customers, setCustomers] = useState([]);
    const [selectedCustomer, setSelectedCustomer] = useState(null);
    const [mapMode, setMapMode] = useState('Loading...'); // 'Online', 'Offline Map', 'Offline Mode'
    const [useOfflineMap, setUseOfflineMap] = useState(false);
    const [isOnline, setIsOnline] = useState(true);

    // Check map mode and location on mount
    useEffect(() => {
        const initializeMap = async () => {
            try {
                // Clear all customer data and force a fresh download
                await clearAllCustomerData();

                // Get location permission and current location
                let { status } = await Location.requestForegroundPermissionsAsync();
                if (status === 'granted') {
                    let currentLocation = await Location.getCurrentPositionAsync({});
                    setLocation(currentLocation);
                }

                // Check offline map preference
                const offlineMapPref = await AsyncStorage.getItem(OFFLINE_MAP_KEY);
                const shouldUseOffline = offlineMapPref === 'true';
                setUseOfflineMap(shouldUseOffline);

                // Determine map mode
                updateMapMode(shouldUseOffline);

                // At this point, trigger your customer download logic (e.g., call fetchAllCustomers or similar)
                // TODO: Insert your customer download trigger here if not automatic

                // Wait for download to complete, then load all customers
                // For now, just try to load (will be empty until download completes)
                const all = await loadAllCustomers();
                setCustomers(all);
                console.log('[SearchCustomerLocation] Loaded customers:', all.length);
                if (all.length > 0) {
                    console.log('[SearchCustomerLocation] Sample customer:', all[0]);
                }
            } catch (error) {
                console.log('[SearchCustomerLocation] Error initializing:', error);
            }
        };
        initializeMap();
    }, []);

    const updateMapMode = (useOffline) => {
        if (useOffline && MapStore.isReady && MapStore.mapTilesPath) {
            setMapMode('Using Offline Map 📦');
        } else if (useOffline && !MapStore.isReady) {
            setMapMode('Offline Map Enabled (Downloading...) ⏳');
        } else {
            setMapMode('Using Online Map 🌐');
        }
    };


    // When a customer is selected from search, update map center/zoom/marker
    const [mapProps, setMapProps] = useState({});
    const handleCustomerSelect = (cust) => {
        setSelectedCustomer(cust);
        if (cust && cust.latitude && cust.longitude) {
            setMapProps({
                initialCenter: [cust.latitude, cust.longitude],
                initialZoom: 17,
                markers: [{
                    latitude: cust.latitude,
                    longitude: cust.longitude,
                    label: `${cust.meterNumber || ''} ${cust.name || ''}`.trim(),
                    color: '#f59e42',
                    title: cust.name,
                    description: cust.address
                }]
            });
        }
    };

    return (
        <SafeAreaView style={styles.container}>
            <StatusBar barStyle="dark-content" backgroundColor="#ffffff" translucent />

            {/* Header */}
            <AppHeader
                title="Search Customer Location"
                onMenuPress={onMenuPress}
            />



            {/* Map */}
            <Text style={{ textAlign: 'center', color: '#2563eb', fontWeight: 'bold', marginTop: 8 }}>
                Customers loaded: {customers.length}
            </Text>
            <LeafletMap
                zoom={12}
                userLocation={location?.coords}
                style={styles.map}
                customers={customers}
                onCustomerSelect={handleCustomerSelect}
                {...mapProps}
            />
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#ffffff',
    },
    mapModeLabel: {
        paddingHorizontal: 16,
        paddingVertical: 8,
        backgroundColor: '#f3f4f6',
        borderBottomWidth: 1,
        borderBottomColor: '#e5e7eb',
    },
    mapModeText: {
        fontSize: 12,
        fontWeight: '600',
        color: '#374151',
    },
    map: {
        flex: 1,
    },
});

export default SearchCustomerLocation;
