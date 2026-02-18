import React, { useState } from 'react';
import { StyleSheet, Text, View, TextInput, TouchableOpacity, SafeAreaView, StatusBar, KeyboardAvoidingView, Platform, Image, ActivityIndicator, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AuthService from './services/AuthService';
import CompanyLogo from './components/CompanyLogo';

export default function Login({ onLogin }) {
  const [userId, setUserId] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const handleLogin = async () => {
    // Validate input
    if (!userId.trim()) {
      setError('Please enter your username');
      return;
    }

    if (!password.trim()) {
      setError('Please enter your password');
      return;
    }

    setIsLoading(true);
    setError('');

    try {
      const result = await AuthService.login(userId, password);

      if (result.success) {
        console.log('Login successful:', result.data);
        onLogin();
      } else {
        setError(result.error || 'Login failed. Please try again.');
      }
    } catch (error) {
      console.error('Login error:', error);
      setError('An unexpected error occurred. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#ffffff" />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.main}>
          {/* Logo */}
          <View style={styles.logoWrapper}>
            <CompanyLogo logoSize={100} />
          </View>

          <Text style={styles.welcome}>WELCOME BACK</Text>

          <View style={styles.formArea}>
            {/* Error Message */}
            {error ? (
              <View style={styles.errorContainer}>
                <Ionicons name="alert-circle" size={16} color="#ef4444" />
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            <View style={styles.inputRow}>
              <Ionicons name="person" size={20} color="#6C6C6C" style={styles.inputIcon} />
              <TextInput
                style={styles.inputField}
                placeholder="Username"
                placeholderTextColor="#6C6C6C"
                autoCapitalize="none"
                returnKeyType="next"
                value={userId}
                onChangeText={(text) => {
                  setUserId(text);
                  if (error) setError(''); // Clear error when user starts typing
                }}
                editable={!isLoading}
              />
            </View>
            <View style={styles.inputRow}>
              <Ionicons name="lock-closed" size={20} color="#6C6C6C" style={styles.inputIcon} />
              <TextInput
                style={styles.inputField}
                placeholder="Password"
                placeholderTextColor="#6C6C6C"
                secureTextEntry
                returnKeyType="done"
                value={password}
                onChangeText={(text) => {
                  setPassword(text);
                  if (error) setError(''); // Clear error when user starts typing
                }}
                editable={!isLoading}
                onSubmitEditing={handleLogin}
              />
            </View>
            <TouchableOpacity
              style={[styles.loginButton, isLoading && styles.loginButtonDisabled]}
              activeOpacity={0.85}
              onPress={handleLogin}
              disabled={isLoading}
            >
              {isLoading ? (
                <View style={styles.loadingContainer}>
                  <ActivityIndicator size="small" color="#ffffff" />
                  <Text style={styles.loginButtonText}>LOGGING IN...</Text>
                </View>
              ) : (
                <Text style={styles.loginButtonText}>LOGIN</Text>
              )}
            </TouchableOpacity>
          </View>

          <View style={styles.spacer} />

          {/* Footer */}
          <View style={styles.footer}>
            <Text style={styles.footerOrg}>© DAVAO CITY WATER DISTRICT 2021</Text>
            <Text style={styles.footerVersion}>ver. 2.5.10</Text>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const BRAND_BLUE = '#1e3a8a';
const BUTTON_BLUE = '#1e3a8a';
const BORDER_RADIUS = 16;

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#ffffff' },
  flex: { flex: 1 },
  main: {
    flex: 1,
    paddingHorizontal: 24
  },

  // Logo styles
  logoWrapper: {
    alignItems: 'center',
    marginTop: 120,
    marginBottom: 32
  },
  logo: {
    width: 100,
    height: 100,
  },

  // Welcome text
  welcome: {
    fontSize: 24,
    fontWeight: '700',
    letterSpacing: 1,
    color: BRAND_BLUE,
    textAlign: 'center',
    marginBottom: 32,
  },

  // Form styles
  formArea: {
    width: '100%'
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderRadius: BORDER_RADIUS,
    borderWidth: 1,
    borderColor: '#e5e7eb',
    paddingHorizontal: 16,
    height: 56,
    marginBottom: 16,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
  },
  inputIcon: { marginRight: 12 },
  inputField: { flex: 1, fontSize: 16, color: '#222' },
  loginButton: {
    backgroundColor: BUTTON_BLUE,
    borderRadius: BORDER_RADIUS,
    height: 56,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 6,
  },
  loginButtonText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: 1
  },
  loginButtonDisabled: {
    opacity: 0.7,
  },
  loadingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  errorContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fef2f2',
    borderColor: '#fecaca',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 16,
  },
  errorText: {
    color: '#ef4444',
    fontSize: 14,
    fontWeight: '500',
    marginLeft: 6,
    flex: 1,
  },

  // Spacer to push footer to bottom
  spacer: {
    flex: 1,
  },

  // Footer styles
  footer: {
    alignItems: 'center',
    marginBottom: 24,
    paddingTop: 16
  },
  footerOrg: {
    fontSize: 12,
    fontWeight: '600',
    color: '#6C6C6C',
    letterSpacing: 0.5,
    textAlign: 'center'
  },
  footerVersion: {
    fontSize: 12,
    color: '#6C6C6C',
    marginTop: 4,
    textAlign: 'center'
  },
});
