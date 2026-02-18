import React, { useState, useEffect, useRef } from 'react';
import { StyleSheet, Text, View, SafeAreaView, StatusBar, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import MapStore from './stores/MapStore';
import LeafletMap from './components/LeafletMap';
import AppHeader from './components/AppHeader';
import MapCompanyHeader from './components/MapCompanyHeader';
import GisCustomerInterceptor from './services/gisCustomerInterceptor';
import MapFooter from './components/MapFooter';
import CustomerSearchBar from './components/CustomerSearchBar';

const OFFLINE_MAP_KEY = '@offline_map_enabled';

const SearchCustomerLocation = ({ onMenuPress }) => {
    const insets = useSafeAreaInsets();
    const headerPaddingTop = Math.max(insets.top, Platform.OS === 'android' ? StatusBar.currentHeight || 0 : 0) + 12;

    const [location, setLocation] = useState(null);
    const [selectedCustomer, setSelectedCustomer] = useState(null);
    const [isLoading, setIsLoading] = useState(true);
    const [loadingMessage, setLoadingMessage] = useState('Initializing...');
    const [hasCustomerData, setHasCustomerData] = useState(false);
    const [customerCount, setCustomerCount] = useState(0);

    // Initialize on mount
    useEffect(() => {
        const initializeMap = async () => {
            try {
                setIsLoading(true);
                setLoadingMessage('Initializing...');

                // Initialize SQLCipher database
                setLoadingMessage('Opening secure database...');
                const initialized = await GisCustomerInterceptor.initialize();

                if (!initialized) {
                    console.log('[SearchCustomerLocation] Failed to initialize database');
                    setLoadingMessage('Database error');
                    setHasCustomerData(false);
                    setIsLoading(false);
                    return;
                }

                // Get customer count
                setLoadingMessage('Checking database...');
                const count = await GisCustomerInterceptor.getCustomerCount();
                setCustomerCount(count);

                if (count === 0) {
                    console.log('[SearchCustomerLocation] Database empty');
                    setLoadingMessage('No customers found');
                    setHasCustomerData(false);
                } else {
                    console.log('[SearchCustomerLocation] Found', count, 'records');
                    setHasCustomerData(true);
                }

                // Get location permission and current location
                setLoadingMessage('Getting location...');
                try {
                    let { status } = await Location.requestForegroundPermissionsAsync();
                    if (status === 'granted') {
                        // Race against a timeout to prevent hanging
                        const locationPromise = (async () => {
                            try {
                                return (await Location.getLastKnownPositionAsync()) ??
                                    (await Location.getCurrentPositionAsync({
                                        accuracy: Location.Accuracy.Balanced,
                                    }));
                            } catch (e) {
                                return null;
                            }
                        })();

                        // Timeout after 5 seconds
                        const timeoutPromise = new Promise((resolve) => setTimeout(() => resolve(null), 5000));

                        let currentLocation = await Promise.race([locationPromise, timeoutPromise]);
                        if (currentLocation) setLocation(currentLocation);
                    }
                } catch (locationError) {
                    console.log('[SearchCustomerLocation] Location error (continuing):', locationError);
                }

                setIsLoading(false);
            } catch (error) {
                console.error('[SearchCustomerLocation] Error initializing:', error);
                setLoadingMessage(`Error: ${error.message}`);
                setIsLoading(false);
                setHasCustomerData(false);
            }
        };

        initializeMap();
    }, []);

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
                    label: `${cust.meterNumber || cust.meterNumber || ''} ${cust.name || ''}`.trim(),
                    isCustomer: true,
                    title: cust.name,
                    description: `${cust.meterNumber || ''}<br>${cust.address || ''}`
                }]
            });
            console.log('[SearchCustomerLocation] Customer selected:', cust.name, 'at', cust.latitude, cust.longitude);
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

            {/* Content */}
            {isLoading ? (
                <View style={styles.loadingContainer}>
                    <Text style={styles.loadingText}>{loadingMessage}</Text>
                </View>
            ) : !hasCustomerData ? (
                <View style={styles.emptyContainer}>
                    <Text style={styles.emptyText}>
                        {customerCount === 0 ? 'Database is empty' : 'Database not available'}
                    </Text>
                    <Text style={styles.emptySubText}>
                        Please download the secure database from Settings
                    </Text>
                    <Text style={styles.emptyHint}>
                        Settings → Secure Database → Download Database
                    </Text>
                </View>
            ) : (
                <>


                    {/* Map */}
                    <View style={styles.mapWrapper}>
                        <MapCompanyHeader />

                        <LeafletMap
                            zoom={12}
                            userLocation={location?.coords}
                            style={styles.map}
                            customers={[]}
                            onCustomerSelect={handleCustomerSelect}
                            hasCustomerData={hasCustomerData}
                            {...mapProps}
                        />

                        {/* Search Bar Overlay */}
                        <View style={styles.searchOverlay}>
                            <CustomerSearchBar
                                onCustomerSelect={handleCustomerSelect}
                                placeholder="Search by account number, meter..."
                            />
                        </View>

                        <MapFooter
                            customerCount={customerCount}
                        />
                    </View>
                </>
            )}
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#ffffff',
    },
    loadingContainer: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: '#e5e7eb',
    },
    loadingText: {
        color: '#6b7280',
        fontSize: 14,
        fontWeight: '500',
    },
    emptyContainer: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: '#f9fafb',
        paddingHorizontal: 20,
    },
    emptyText: {
        fontSize: 18,
        fontWeight: '600',
        color: '#374151',
        marginBottom: 8,
        textAlign: 'center',
    },
    emptySubText: {
        fontSize: 14,
        color: '#6b7280',
        textAlign: 'center',
        marginBottom: 4,
    },
    emptyHint: {
        fontSize: 12,
        color: '#9ca3af',
        textAlign: 'center',
        marginTop: 8,
        fontStyle: 'italic',
    },
    mapWrapper: {
        flex: 1,
        position: 'relative',
    },
    map: {
        flex: 1,
    },
    searchOverlay: {
        position: 'absolute',
        top: 90,
        left: 12,
        right: 12,
        zIndex: 1000,
    }
});

export default SearchCustomerLocation;
