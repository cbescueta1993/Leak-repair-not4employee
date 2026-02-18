import React, { useState, useCallback } from 'react';
import {
  StyleSheet,
  View,
  TextInput,
  TouchableOpacity,
  FlatList,
  Text,
  ActivityIndicator,
  Keyboard
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import GisCustomerInterceptor from '../services/gisCustomerInterceptor';

/**
 * CustomerSearchBar - Search component that uses the CustomerDatabase (SQLCipher)
 * 
 * Props:
 * - onCustomerSelect: callback when customer is selected
 * - placeholder: search input placeholder text
 * - style: additional styles for the container
 */
const CustomerSearchBar = ({ onCustomerSelect, placeholder = 'Search customers...', style }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showResults, setShowResults] = useState(false);

  const handleSearch = useCallback(async (query) => {
    setSearchQuery(query);

    if (!query.trim() || query.length < 5) {
      setSearchResults([]);
      setShowResults(false);
      return;
    }

    try {
      setIsSearching(true);
      setShowResults(true);

      // Search in SQLCipher database
      const results = await GisCustomerInterceptor.searchCustomers(query);

      console.log('[CustomerSearchBar] Search results:', results?.length || 0);
      setSearchResults(results || []);
      setIsSearching(false);
    } catch (error) {
      console.error('[CustomerSearchBar] Search error:', error);
      setSearchResults([]);
      setIsSearching(false);
    }
  }, []);

  const handleSelectCustomer = (customer) => {
    console.log('[CustomerSearchBar] Customer selected:', customer);

    // Clear search and hide results
    setSearchQuery('');
    setSearchResults([]);
    setShowResults(false);
    Keyboard.dismiss();

    // Notify parent component
    if (onCustomerSelect) {
      onCustomerSelect(customer);
    }
  };

  const renderCustomerItem = ({ item }) => (
    <TouchableOpacity
      style={styles.resultItem}
      onPress={() => handleSelectCustomer(item)}
      activeOpacity={0.7}
    >
      <View style={styles.resultContent}>
        <Text style={styles.customerName} numberOfLines={1}>
          {item.name || 'Unknown'}
        </Text>
        <Text style={styles.customerDetails} numberOfLines={1}>
          Account: {item.account_number || item.accountNumber || 'N/A'}
        </Text>
        <Text style={styles.customerDetails} numberOfLines={1}>
          Meter: {item.meter_number || item.meterNumber || 'N/A'}
        </Text>
        {item.address && (
          <Text style={styles.customerAddress} numberOfLines={2}>
            {item.address}
          </Text>
        )}
      </View>
      <Ionicons name="chevron-forward" size={20} color="#9ca3af" />
    </TouchableOpacity>
  );

  return (
    <View style={[styles.container, style]}>
      {/* Search Bar */}
      <View style={styles.searchBar}>
        <Ionicons name="search" size={20} color="#6b7280" style={styles.searchIcon} />
        <TextInput
          style={styles.searchInput}
          placeholder={placeholder}
          value={searchQuery}
          onChangeText={handleSearch}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
        />
        {searchQuery.length > 0 && (
          <TouchableOpacity
            style={styles.clearButton}
            onPress={() => {
              setSearchQuery('');          // Clear input
              setSearchResults([]);        // Clear results
              setShowResults(false);       // Hide results container
              Keyboard.dismiss();          // Dismiss keyboard
            }}
            activeOpacity={0.7}
          >
            <Ionicons name="close-circle" size={20} color="#9ca3af" />
          </TouchableOpacity>
        )}
      </View>
      <Text style={styles.searchDescription}>
        You can search for Account Number, Meter Number, Address and more.
      </Text>

      {/* Search Results */}
      {showResults && (
        <View style={styles.resultsContainer}>
          {isSearching ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="small" color="#3b82f6" />
              <Text style={styles.loadingText}>Searching...</Text>
            </View>
          ) : searchResults.length === 0 ? (
            <View style={styles.emptyContainer}>
              <Ionicons name="search-outline" size={32} color="#9ca3af" />
              <Text style={styles.emptyText}>No customers found</Text>
              <Text style={styles.emptyHint}>
                Try searching by account number, meter, or address
              </Text>
            </View>
          ) : (
            <FlatList
              data={searchResults}
              renderItem={renderCustomerItem}
              keyExtractor={(item, index) => `customer-${item.id || item.account_number || 'unknown'}-${index}`}
              style={styles.resultsList}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={true}
              maxToRenderPerBatch={10}
              windowSize={10}
            />
          )}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    zIndex: 10, // Keep zIndex to ensure it's on top of other elements if needed
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#e5e7eb',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  searchIcon: {
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    color: '#1f2937',
    padding: 0,
  },
  clearButton: {
    padding: 4,
    marginLeft: 4,
  },
  resultsContainer: {
    position: 'absolute',
    top: 60,
    left: 0,
    right: 0,
    backgroundColor: '#fff',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e5e7eb',
    maxHeight: 400,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 5,
  },
  loadingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  loadingText: {
    marginLeft: 10,
    fontSize: 14,
    color: '#6b7280',
  },
  emptyContainer: {
    alignItems: 'center',
    padding: 30,
  },
  emptyText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#6b7280',
    marginTop: 8,
    marginBottom: 4,
  },
  emptyHint: {
    fontSize: 12,
    color: '#9ca3af',
    textAlign: 'center',
  },
  resultsList: {
    maxHeight: 400,
  },
  resultItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#f3f4f6',
  },
  resultContent: {
    flex: 1,
  },
  customerName: {
    fontSize: 15,
    fontWeight: '600',
    color: '#1f2937',
    marginBottom: 4,
  },
  customerDetails: {
    fontSize: 12,
    color: '#6b7280',
    marginBottom: 2,
  },
  customerAddress: {
    fontSize: 12,
    color: '#9ca3af',
    marginTop: 4,
    lineHeight: 16,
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
});

export default CustomerSearchBar;
