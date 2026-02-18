import React, { useState, useEffect } from 'react';
import { WebView } from 'react-native-webview';
import { View, ActivityIndicator, Text, TextInput, TouchableOpacity, FlatList, StyleSheet } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import { Asset } from 'expo-asset';
import MapStore from '../stores/MapStore';

const OFFLINE_MAP_KEY = '@offline_map_enabled';
const LOGO_FILENAME = 'logodcwd.png';
const LOGO_ASSET_PATH = require('../assets/images/logodcwd.png');

/**
 * Copy logo from assets to FileSystem.documentDirectory
 * Checks if file exists first to avoid unnecessary copying
 */
const copyLogoToFileSystem = async () => {
  try {
    const logoPath = `${FileSystem.documentDirectory}${LOGO_FILENAME}`;

    // Check if logo already exists in document directory
    const fileInfo = await FileSystem.getInfoAsync(logoPath);

    if (fileInfo.exists) {
      console.log('[LeafletMap] Logo already exists in filesystem:', logoPath);
      return logoPath;
    }

    // Load asset and get its URI
    const asset = Asset.fromModule(LOGO_ASSET_PATH);
    await asset.downloadAsync();

    console.log('[LeafletMap] Copying logo from assets to filesystem...');
    console.log('[LeafletMap] Asset URI:', asset.localUri || asset.uri);

    // Copy file to document directory
    await FileSystem.copyAsync({
      from: asset.localUri || asset.uri,
      to: logoPath
    });

    console.log('[LeafletMap] Logo copied successfully to:', logoPath);
    return logoPath;
  } catch (error) {
    console.error('[LeafletMap] Error copying logo to filesystem:', error);
    return null;
  }
};

// Styles for the search bar overlay
const searchBarStyles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 90,
    left: 10,
    right: 10,
    zIndex: 1000,
    width: '90%',
    maxWidth: 400,
    alignSelf: 'center',
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: '#ccc',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  icon: {
    fontSize: 18,
    color: '#9CA3AF',
    marginRight: 6,
  },
  input: {
    flex: 1,
    fontSize: 16,
    paddingVertical: 0,
    color: '#222',
  },
  clear: {
    marginLeft: 8,
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
  clearIcon: {
    fontSize: 20,
    color: '#ef4444',
    fontWeight: 'bold',
  },
  searchDescription: {
    fontSize: 12,
    color: '#374151',
    textAlign: 'center',
    fontWeight: '500',
    backgroundColor: 'rgba(255,255,255,0.9)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    marginTop: 4,
    marginBottom: 2,
  },
  camera: {
    marginLeft: 8,
  },
  cameraIcon: {
    fontSize: 20,
    color: '#2563eb',
  },
  suggestionsBox: {
    backgroundColor: '#fff',
    borderRadius: 8,
    marginTop: 2,
    maxHeight: 180,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  suggestionItem: {
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  suggestionText: {
    fontSize: 15,
    color: '#374151',
  },
});

/**
 * Leaflet Map Component using WebView
 * Works reliably in standalone APK builds with OpenStreetMap tiles
 * Supports offline mode with cached tiles from MapStore
 * Respects user's offline mode preference even when online
 */
const LeafletMap = ({
  latitude = 7.073719,
  longitude = 125.591346,
  zoom = 12,
  initialCenter = null,
  initialZoom = null,
  markers = [],
  polylines = [],
  showUserLocation = true,
  userLocation = null,
  onMarkerPress,
  onMapPress,
  tileUrl = null,
  style,
  onCustomerSelect, // Callback when a customer is selected
  hasCustomerData = false,
  onStatusChange
}) => {
  // --- Customer Search State ---
  const [searchText, setSearchText] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [allCustomers, setAllCustomers] = useState([]);

  // Load and combine all customer chunks from AsyncStorage
  useEffect(() => {

  }, []);


  // --- Map State ---
  const [isOnline, setIsOnline] = useState(true);
  const [useOfflineMap, setUseOfflineMap] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const [logoPath, setLogoPath] = useState(null);



  // Initialize logo on component mount
  useEffect(() => {
    let mounted = true;

    const initializeLogo = async () => {
      const path = await copyLogoToFileSystem();
      if (mounted) {
        setLogoPath(path);
        console.log('[LeafletMap] Logo path set:', path);
      }
    };

    initializeLogo();

    return () => {
      mounted = false;
    };
  }, []);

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

          console.log(`[LeafletMap] Network: ${online ? 'Online' : 'Offline'}`);
          console.log(`[LeafletMap] Offline map preference: ${shouldUseOffline ? 'Enabled' : 'Disabled'}`);
          console.log(`[LeafletMap] MapStore ready: ${MapStore.isReady}`);
          console.log(`[LeafletMap] MapStore path: ${MapStore.mapTilesPath || 'N/A'}`);
        }
      } catch (error) {
        console.warn('[LeafletMap] Error checking status:', error);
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
        console.log(`[LeafletMap] Network changed: ${online ? 'Online' : 'Offline'}`);
      }
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [useOfflineMap]);

  // Use initialCenter if provided, otherwise use latitude/longitude
  const centerLat = initialCenter ? initialCenter[0] : latitude;
  const centerLng = initialCenter ? initialCenter[1] : longitude;
  const mapZoom = initialZoom || zoom;

  // Use passed userLocation or try to get from props
  const userLat = userLocation ? userLocation.latitude : latitude;
  const userLng = userLocation ? userLocation.longitude : longitude;

  // Determine tile URL based on offline mode and availability
  const getEffectiveTileUrl = () => {
    // If custom tileUrl is passed (from ReportScreen), use it
    if (tileUrl) {
      console.log('[LeafletMap] Using custom tile URL:', tileUrl);
      return tileUrl;
    }

    // If offline mode is enabled AND MapStore has offline tiles ready, use offline tiles
    if (useOfflineMap && MapStore.isReady && MapStore.mapTilesPath) {
      // Check if path already starts with file:// or /
      let offlineTileUrl;
      if (MapStore.mapTilesPath.startsWith('file://')) {
        offlineTileUrl = `${MapStore.mapTilesPath}{z}/{x}/{y}.png`;
      } else {
        offlineTileUrl = `file://${MapStore.mapTilesPath}{z}/{x}/{y}.png`;
      }
      console.log('[LeafletMap] Using offline tiles:', offlineTileUrl);
      console.log('[LeafletMap] MapStore path:', MapStore.mapTilesPath);
      return offlineTileUrl;
    }

    // Default to online tiles
    console.log('[LeafletMap] Using online tiles');
    return 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
  };

  const effectiveTileUrl = getEffectiveTileUrl();
  const isUsingOfflineTiles = effectiveTileUrl.startsWith('file://');

  // Show loading state while checking status or logo is not ready
  if (!isReady || !logoPath) {
    return (
      <View style={[{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#e5e7eb' }, style]}>
        <ActivityIndicator size="large" color="#2563eb" />
        <Text style={{ marginTop: 10, color: '#6b7280' }}>Loading map...</Text>
      </View>
    );
  }

  // Add marker for selected customer
  const customerMarker = selectedCustomer && selectedCustomer.latitude && selectedCustomer.longitude ? [{
    latitude: selectedCustomer.latitude,
    longitude: selectedCustomer.longitude,
    label: `${selectedCustomer.meterNumber || ''} ${selectedCustomer.name || ''}`.trim(),
    color: '#f59e42',
    title: selectedCustomer.name,
    description: selectedCustomer.address
  }] : [];

  // Combine all markers
  const allMarkers = [...markers, ...customerMarker];

  const htmlContent = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
      <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
      <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"><\/script>
      <style>
        body, html, #map { 
          margin: 0; 
          padding: 0; 
          height: 100%; 
          width: 100%;
        }
        .custom-marker {
          width: 32px;
          height: 32px;
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
          color: white;
          font-weight: bold;
          font-size: 14px;
          border: 3px solid white;
          box-shadow: 0 2px 8px rgba(0,0,0,0.3);
        }
        .leaflet-bottom.leaflet-left {
          margin-bottom: 70px;
        }
          .customer-wrapper {
          position: relative;
          width: 30px;
          height: 52px;
        }

        .customer-label {
          position: absolute;
          bottom: 20px;
          left: 50%;
          transform: translateX(-50%);
          background: white;
          padding: 4px 8px;
          border-radius: 6px;
          font-size: 11px;
          font-weight: 600;
          white-space: nowrap;
          box-shadow: 0 2px 6px rgba(0,0,0,0.25);
        }

        .customer-pin {
          position: absolute;
          bottom: 0;
          left: 50%;
          width: 20px;
          height: 20px;
          background: #dc2626;
          transform: translateX(-50%) rotate(-45deg);
          border-radius: 50% 50% 50% 0;
          box-shadow: 0 2px 6px rgba(0,0,0,0.4);
        }

        .customer-pin::after {
          content: '';
          width: 8px;
          height: 8px;
          background: white;
          border-radius: 50%;
          position: absolute;
          top: 6px;
          left: 6px;
        }

        .leaflet-marker-icon {
          transform-origin: bottom center;
        }

      </style>
    </head>
    <body>
      <div id="map"></div>
      <script>
        // Initialize map
        const userLocationCoords = [${userLat}, ${userLng}];
        const mapCenterCoords = [${centerLat}, ${centerLng}];
        const mapZoomLevel = ${mapZoom};

        const map = L.map('map', {
          center: mapCenterCoords,
          zoom: mapZoomLevel,
          minZoom: 0,
          maxZoom: 19,
          maxNativeZoom: 17,
          zoomControl: false
        });

        // Choose tile source based on offline mode
        const tileUrl = '${effectiveTileUrl}';
        const isOffline = ${isUsingOfflineTiles ? 'true' : 'false'};
        const isOnline = ${isOnline ? 'true' : 'false'};

        const attribution = '${isUsingOfflineTiles ? 'Davao Roads © DCWD' : '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}';

        console.log('Using tile URL:', tileUrl);
        console.log('Is offline:', isOffline);
        console.log('Is online:', isOnline);

        // Add tile layer
        L.tileLayer(tileUrl, {
          attribution: attribution,
          maxZoom: 19,
          maxNativeZoom: 17,
          tileSize: 256,
          errorTileUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
          crossOrigin: true
        }).addTo(map);

        // Add zoom control
        L.control.zoom({
          position: 'bottomleft'
        }).addTo(map);

        console.log('🗺️ Map initialized with tiles:', tileUrl);
        console.log('📦 Using offline tiles:', isOffline);

        // Add custom icon function
        function createCustomIcon(label, color) {
          return L.divIcon({
            className: 'custom-div-icon',
            html: '<div class="custom-marker" style="background-color: ' + color + ';">' + label + '</div>',
            iconSize: [32, 32],
            iconAnchor: [16, 16]
          });
        }

        function createCustomerPin(label) {
          return L.divIcon({
            className: 'customer-pin-wrapper',
            html:
              '<div class="customer-wrapper">' +
                
                '<div class="customer-pin"></div>' +
              '</div>',
            iconSize: [30, 52],        // includes label space
            iconAnchor: [15, 52],      // 👈 bottom center = pin tip
            popupAnchor: [0, -52]
          });
        }
        //REMOVED '<div class="customer-label">' + label + '</div>' +


        // Add markers with custom styling
        var markers = ${JSON.stringify(allMarkers)};
        markers.forEach(function(marker) {
        var lat = marker.position ? marker.position[0] : marker.latitude;
        var lng = marker.position ? marker.position[1] : marker.longitude;
        var label = marker.label || '';
        var color = marker.color || '#3b82f6';
        
        var icon;

        if (marker.isCustomer) {
          icon = createCustomerPin(label);
        } else if (label) {
          icon = createCustomIcon(label, color);
        } else {
          icon = L.Icon.Default();
        }

        var m = L.marker([lat, lng], { icon: icon }).addTo(map);

        if (marker.title || marker.description) {
          if (marker.isCustomer) {
            L.marker([lat, lng], { icon: icon })
              .addTo(map)
              .bindPopup(
                '<b>' + (marker.title || '') + '</b><br>' + (marker.description || ''), 
                {
                  offset: [0, 40]  // 🔹 move popup closer to marker
                }
              )
              .openPopup();
          } else {
            L.marker([lat, lng], { icon: icon })
              .addTo(map)
              .bindPopup('<b>' + (marker.title || '') + '</b><br>' + (marker.description || ''));
          }
        }
      });


        // User location marker with pulsing dot
        var userIcon = L.divIcon({
          className: 'user-location-marker',
          html: '<div style="position: relative; width: 32px; height: 32px;">' +
                  '<div style="position: absolute; width: 32px; height: 32px; background-color: rgba(59, 130, 246, 0.3); border-radius: 50%; animation: pulse 2s infinite;"></div>' +
                  '<div style="position: absolute; width: 20px; height: 20px; top: 6px; left: 6px; background-color: #3b82f6; border: 4px solid white; border-radius: 50%; box-shadow: 0 3px 10px rgba(0,0,0,0.4);"></div>' +
                '</div>' +
                '<style>@keyframes pulse { 0% { transform: scale(1); opacity: 1; } 50% { transform: scale(1.8); opacity: 0.5; } 100% { transform: scale(2.5); opacity: 0; }}</style>',
          iconSize: [32, 32],
          iconAnchor: [16, 16]
        });
        
        // User location marker
        L.marker([${userLat}, ${userLng}], { 
          icon: userIcon,
          interactive: false,
          keyboard: false,
          zIndexOffset: -1000
        })
          .addTo(map)
          .bindPopup('<b>📍 Your Current Location</b>');
        
        console.log('✅ User location marker added at:', ${userLat}, ${userLng});

        // Add polylines
        var polylines = ${JSON.stringify(polylines)};
        polylines.forEach(function(polyline) {
          var coordinates = polyline.coordinates || [];
          var color = polyline.color || '#3b82f6';
          var weight = polyline.weight || 4;
          var opacity = polyline.opacity || 0.7;
          
          L.polyline(coordinates, {
            color: color,
            weight: weight,
            opacity: opacity,
            smoothFactor: 1
          }).addTo(map);
        });

        // Handle map clicks
        map.on('click', function(e) {
          window.ReactNativeWebView.postMessage(JSON.stringify({
            type: 'mapPress',
            latitude: e.latlng.lat,
            longitude: e.latlng.lng
          }));
        });

        // Notify React Native that map is ready
        window.ReactNativeWebView.postMessage(JSON.stringify({
          type: 'mapReady'
        }));
      </script>
    </body>
    </html>
  `;

  const handleMessage = (event) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);

      if (data.type === 'mapPress' && onMapPress) {
        onMapPress({
          latitude: data.latitude,
          longitude: data.longitude
        });
      } else if (data.type === 'markerPress' && onMarkerPress) {
        onMarkerPress(data.data);
      } else if (data.type === 'mapReady') {
        console.log('[LeafletMap] Map loaded successfully');
        console.log('[LeafletMap] Mode:', isUsingOfflineTiles ? 'Offline Tiles' : (isOnline ? 'Online' : 'Offline'));
      }
    } catch (error) {
      console.error('[LeafletMap] Error handling message:', error);
    }
  };

  // Main component render
  return (
    <View style={[{ flex: 1 }, style]}>
      {/* Search Bar Overlay (native, for accessibility and keyboard) */}


      {/* WebView with map */}
      <WebView
        source={{ html: htmlContent, baseUrl: 'file:///' }}
        style={{ flex: 1 }}
        javaScriptEnabled={true}
        domStorageEnabled={true}
        allowFileAccess={true}
        allowUniversalAccessFromFileURLs={true}
        allowingReadAccessToURL={'file://'}
        originWhitelist={['*']}
        onMessage={handleMessage}
        renderLoading={() => (
          <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
            <ActivityIndicator size="large" color="#2563eb" />
          </View>
        )}
      />
    </View>
  );
};

export default LeafletMap;
