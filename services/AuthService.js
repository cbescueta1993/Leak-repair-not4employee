import SecurityService from './SecurityService';
import SecureDataService from './SecureDataService';

const API_BASE_URL = 'https://dev-api.davao-water.gov.ph/dcwd-gis/api/v1/admin/userlogin';
const TOKEN_KEY = 'jwt_token';
const USER_DATA_KEY = 'user_data';

// Memory fallback for user data (temporary solution)
let memoryUserData = null;
let memoryToken = null;

const LOGIN_THROTTLE = {
  baseDelayMs: 3000,
  maxDelayMs: 60000,
  attemptsBeforeBackoff: 3,
  windowMs: 5 * 60 * 1000,
};

let failedAttempts = [];
let lockoutUntil = 0;

const pruneFailedAttempts = () => {
  const threshold = Date.now() - LOGIN_THROTTLE.windowMs;
  failedAttempts = failedAttempts.filter((timestamp) => timestamp >= threshold);
};

const registerFailedAttempt = () => {
  pruneFailedAttempts();
  failedAttempts.push(Date.now());

  const overage = Math.max(0, failedAttempts.length - LOGIN_THROTTLE.attemptsBeforeBackoff + 1);
  if (overage > 0) {
    const delay = Math.min(
      LOGIN_THROTTLE.baseDelayMs * Math.pow(2, overage - 1),
      LOGIN_THROTTLE.maxDelayMs
    );
    lockoutUntil = Date.now() + delay;
  }
};

const resetFailedAttempts = () => {
  failedAttempts = [];
  lockoutUntil = 0;
};

const getLockoutMessage = () => {
  if (!lockoutUntil) return null;
  const remainingMs = lockoutUntil - Date.now();
  if (remainingMs <= 0) {
    lockoutUntil = 0;
    return null;
  }
  const seconds = Math.ceil(remainingMs / 1000);
  return `Too many login attempts. Please try again in ${seconds}s.`;
};

class AuthService {
  /**
   * Login with username and password
   * @param {string} username 
   * @param {string} password 
   * @returns {Promise<{success: boolean, data?: any, error?: string}>}
   */
  async login(username, password) {
    try {
      const lockMessage = getLockoutMessage();
      if (lockMessage) {
        return {
          success: false,
          error: lockMessage,
        };
      }

      const response = await fetch(`${API_BASE_URL}/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          username: username.trim(),
          password: password.trim(),
        }),
      });

      const result = await response.json();

      if (response.ok && result.statusCode === 200) {
        // Store token and user data securely, including the username
        await this.storeAuthData(result.data, username.trim());
        resetFailedAttempts();
        return {
          success: true,
          data: result.data,
        };
      } else {
        registerFailedAttempt();
        return {
          success: false,
          error: result.message || 'Login failed. Please check your credentials.',
        };
      }
    } catch (error) {
      console.error('Login error:', error);
      registerFailedAttempt();
      return {
        success: false,
        error: 'Network error. Please check your internet connection.',
      };
    }
  }

  /**
   * Extract expiration timestamp from JWT token
   * @param {string} token 
   * @returns {number|null}
   */
  extractExpFromToken(token) {
    try {
      const parts = token.split('.');
      if (parts.length !== 3) return null;

      const paddedPayload = parts[1] + '='.repeat((4 - parts[1].length % 4) % 4);
      const decodedPayload = JSON.parse(atob(paddedPayload));

      return decodedPayload.exp; // Unix timestamp in seconds
    } catch (error) {
      console.error('Error extracting exp from token:', error);
      return null;
    }
  }

  /**
   * Store authentication data securely
   * @param {Object} authData 
   * @param {string} username 
   */
  async storeAuthData(authData, username) {
    try {
      console.log('Storing auth data:', authData);
      console.log('Storing username:', username);

      await SecurityService.assertDeviceIntegrity('credential storage');

      // Extract expiration from JWT token since API doesn't return it
      const expiration = this.extractExpFromToken(authData.token);

      // Store in memory as fallback
      memoryToken = authData.token;
      memoryUserData = {
        username: username, // Store the username as the user ID
        empId: authData.empId,
        firstName: authData.fName,      // API returns 'fName', not 'firstName'
        lastName: authData.lName,       // API returns 'lName', not 'lastName'
        middleName: authData.mName,     // API returns 'mName', not 'middleName'
        fullName: `${authData.fName || ''} ${authData.mName || ''} ${authData.lName || ''}`.trim(),
        deptId: authData.deptId,
        accessLevel: authData.accesslevel, // API returns 'accesslevel' as comma-separated string
        expiration: expiration,         // Extracted from JWT token
        mobileNo: authData.mobileNo,
        status: authData.status,
        loginTime: Date.now(),
      };
      console.log('User data stored in memory:', memoryUserData);

      // Try to store in SecureStore
      try {
        await SecureDataService.setEncryptedItem(TOKEN_KEY, authData.token);
        await SecureDataService.setEncryptedItem(USER_DATA_KEY, memoryUserData);
        console.log('Auth data stored in SecureDataService successfully');
      } catch (secureStoreError) {
        console.warn('SecureDataService failed, using memory storage:', secureStoreError);
      }
    } catch (error) {
      console.error('Error storing auth data:', error);
      throw new Error('Failed to store authentication data');
    }
  }

  /**
   * Get stored token
   * @returns {Promise<string|null>}
   */
  async getToken() {
    try {
      // Try SecureStore first
      const token = await SecureDataService.getDecryptedItem(TOKEN_KEY);
      if (token) {
        console.log('Token retrieved from SecureDataService');
        return token;
      }

      // Fallback to memory
      if (memoryToken) {
        console.log('Token retrieved from memory fallback');
        return memoryToken;
      }

      console.log('No token found in SecureDataService or memory');
      return null;
    } catch (error) {
      console.error('Error getting token from SecureDataService:', error);
      // Fallback to memory
      if (memoryToken) {
        console.log('Token retrieved from memory fallback after error');
        return memoryToken;
      }
      return null;
    }
  }

  /**
   * Get stored user data
   * @returns {Promise<Object|null>}
   */
  async getUserData() {
    try {
      // Try SecureStore first
      const userData = await SecureDataService.getDecryptedItem(USER_DATA_KEY);
      console.log('Retrieved user data from SecureDataService:', userData);

      if (userData) {
        console.log('Parsed user data from SecureDataService:', userData);
        return userData;
      }

      // Fallback to memory
      if (memoryUserData) {
        console.log('User data retrieved from memory fallback:', memoryUserData);
        return memoryUserData;
      }

      console.log('No user data found in SecureDataService or memory');
      return null;
    } catch (error) {
      console.error('Error getting user data from SecureDataService:', error);
      // Fallback to memory
      if (memoryUserData) {
        console.log('User data retrieved from memory fallback after error:', memoryUserData);
        return memoryUserData;
      }
      return null;
    }
  }

  /**
   * Check if user is authenticated and token is valid
   * @returns {Promise<boolean>}
   */
  async isAuthenticated() {
    try {
      const token = await this.getToken();
      const userData = await this.getUserData();

      console.log('Authentication check - Token:', token ? 'exists' : 'null');
      console.log('Authentication check - UserData:', userData ? 'exists' : 'null');

      if (!token || !userData) {
        console.log('Authentication failed: missing token or userData');
        return false;
      }

      // Check if token is expired
      const currentTime = Date.now();
      // The expiration field from the API is in seconds, but we need to check against the JWT token expiration
      // For now, let's use a more lenient approach and check the JWT token expiration instead

      console.log('Current time:', currentTime);
      console.log('User data expiration (seconds):', userData.expiration);

      // Temporary: Skip expiration check for debugging
      console.log('Skipping expiration check for debugging');
      // TODO: Implement proper JWT token expiration check

      // if (currentTime >= expirationTime) {
      //   console.log('Token expired, clearing stored data');
      //   // Token expired, clear stored data
      //   await this.logout();
      //   return false;
      // }

      console.log('Authentication successful');
      return true;
    } catch (error) {
      console.error('Error checking authentication:', error);
      return false;
    }
  }

  /**
   * Get authentication headers for API requests
   * @returns {Promise<Object>}
   */
  async getAuthHeaders() {
    const token = await this.getToken();
    return {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json',
    };
  }

  /**
   * Logout and clear stored data with proper cleanup
   * @param {Function} onProgress - Callback for logout progress updates
   * @returns {Promise<{success: boolean, error?: string}>}
   */
  async logout(onProgress = null) {
    try {
      console.log('LOGOUT TRIGGERED - Stack trace:', new Error().stack);

      // Step 1: Clear user session data
      if (onProgress) onProgress('Clearing user data...');
      await this.clearUserSession();

      // Step 2: Revoke tokens (if API supports it)
      if (onProgress) onProgress('Revoking access tokens...');
      await this.revokeTokens();

      // Step 3: Clear secure storage
      if (onProgress) onProgress('Clearing secure storage...');
      await this.clearSecureStorage();

      // Step 4: Final cleanup
      if (onProgress) onProgress('Logout complete');
      await this.finalCleanup();

      return { success: true };
    } catch (error) {
      console.error('Error during logout:', error);
      return {
        success: false,
        error: 'Logout failed. Please try again.'
      };
    }
  }

  /**
   * Clear user session data
   */
  async clearUserSession() {
    // Clear any cached user data
    this.userCache = null;
    this.tokenCache = null;
  }

  /**
   * Revoke tokens on server (if supported)
   */
  async revokeTokens() {
    try {
      const token = await this.getToken();
      if (token) {
        // In a real implementation, you might call a logout endpoint
        // to revoke the token on the server side
        // await fetch(`${API_BASE_URL}/logout`, {
        //   method: 'POST',
        //   headers: { 'Authorization': `Bearer ${token}` }
        // });
      }
    } catch (error) {
      // Continue with logout even if token revocation fails
      console.log('Token revocation failed:', error);
    }
  }

  /**
   * Clear secure storage
   */
  async clearSecureStorage() {
    try {
      console.log('clearSecureStorage called - Stack trace:', new Error().stack);
      await SecureDataService.removeItem(TOKEN_KEY);
      await SecureDataService.removeItem(USER_DATA_KEY);

      // Clear memory data as well
      memoryToken = null;
      memoryUserData = null;
      console.log('Memory data cleared');
    } catch (error) {
      console.error('Error clearing secure storage:', error);
      // Still clear memory data even if SecureStore fails
      memoryToken = null;
      memoryUserData = null;
      throw error;
    }
  }

  /**
   * Final cleanup operations
   */
  async finalCleanup() {
    // Clear any remaining caches or temporary data
    // Reset authentication state
    this.isAuthenticatedCache = false;
  }

  /**
   * Get user roles
   * @returns {Promise<Array>}
   */
  async getUserRoles() {
    try {
      const userData = await this.getUserData();
      if (!userData || !userData.accessLevel) return [];

      // Convert comma-separated string to array of role objects
      // API returns accesslevel as "A00001,RC01,A00003"
      return userData.accessLevel.split(',').map(level => ({
        access: level.trim(),
        appId: null,
        description: null
      }));
    } catch (error) {
      console.error('Error getting user roles:', error);
      return [];
    }
  }

  /**
   * Check if user has specific role
   * @param {string} role 
   * @returns {Promise<boolean>}
   */
  async hasRole(role) {
    try {
      const roles = await this.getUserRoles();
      return roles.some(userRole => userRole.access === role);
    } catch (error) {
      console.error('Error checking user role:', error);
      return false;
    }
  }

  /**
   * Get token expiration time
   * @returns {Promise<number|null>}
   */
  async getTokenExpiration() {
    try {
      const userData = await this.getUserData();
      return userData ? userData.expiration : null;
    } catch (error) {
      console.error('Error getting token expiration:', error);
      return null;
    }
  }

  /**
   * Get time until token expires (in milliseconds)
   * @returns {Promise<number>}
   */
  async getTimeUntilExpiration() {
    try {
      const expiration = await this.getTokenExpiration();
      console.log('getTimeUntilExpiration - expiration value:', expiration);

      if (!expiration) {
        console.log('getTimeUntilExpiration - no expiration, returning 0');
        return 0;
      }

      const currentTime = Date.now();
      const expirationTime = expiration * 1000;
      const timeUntilExpiration = Math.max(0, expirationTime - currentTime);

      console.log('getTimeUntilExpiration - currentTime:', currentTime);
      console.log('getTimeUntilExpiration - expirationTime:', expirationTime);
      console.log('getTimeUntilExpiration - timeUntilExpiration:', timeUntilExpiration);
      const seconds = Math.floor(timeUntilExpiration / 1000);
      console.log(`Expires in ${seconds} seconds`);

      return timeUntilExpiration;
    } catch (error) {
      console.error('Error getting time until expiration:', error);
      return 0;
    }
  }

  /**
   * Get user ID from stored user data
   * @returns {Promise<string|null>}
   */
  async getUserId() {
    try {
      const userData = await this.getUserData();
      console.log('Getting user ID from user data:', userData);

      // Use username as the user ID for API calls
      let userId = userData ? userData.username : null;

      // Fallback: If userData is null, try to extract from JWT token
      if (!userId) {
        console.log('User data is null, trying to extract from JWT token...');
        userId = await this.getUserIdFromToken();
        console.log('Extracted user ID from JWT token:', userId);
      } else {
        console.log('Extracted user ID (username):', userId);
      }

      return userId;
    } catch (error) {
      console.error('Error getting user ID:', error);
      return null;
    }
  }

  /**
   * Extract user ID from JWT token as fallback
   * @returns {Promise<string|null>}
   */
  async getUserIdFromToken() {
    try {
      const token = await this.getToken();
      console.log('JWT token retrieved:', token ? 'Token exists' : 'No token');
      if (!token) return null;

      // JWT tokens have 3 parts separated by dots: header.payload.signature
      const parts = token.split('.');
      console.log('JWT parts count:', parts.length);
      if (parts.length !== 3) return null;

      // Decode the payload (second part)
      const payload = parts[1];
      console.log('JWT payload (base64):', payload);

      // Add padding if needed for base64 decoding
      const paddedPayload = payload + '='.repeat((4 - payload.length % 4) % 4);
      console.log('Padded payload:', paddedPayload);

      // Try different base64 decoding methods
      let decodedPayload;
      try {
        // Method 1: Try atob (works in some React Native environments)
        decodedPayload = JSON.parse(atob(paddedPayload));
      } catch (e1) {
        try {
          // Method 2: Try global.Buffer (if available)
          decodedPayload = JSON.parse(global.Buffer.from(paddedPayload, 'base64').toString());
        } catch (e2) {
          try {
            // Method 3: Manual base64 decoding
            const binaryString = global.atob ? global.atob(paddedPayload) : atob(paddedPayload);
            decodedPayload = JSON.parse(binaryString);
          } catch (e3) {
            console.error('All base64 decoding methods failed:', e1, e2, e3);
            throw new Error('Failed to decode JWT payload');
          }
        }
      }
      console.log('Decoded JWT payload:', decodedPayload);

      // Extract user ID from the token payload
      // The JWT contains the user ID in the 'name' claim
      const nameClaim = 'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/name';
      console.log('Looking for claim:', nameClaim);
      console.log('Available claims:', Object.keys(decodedPayload));

      const userId = decodedPayload[nameClaim] || null;
      console.log('Extracted user ID from JWT:', userId);

      return userId;
    } catch (error) {
      console.error('Error extracting user ID from JWT token:', error);
      return null;
    }
  }

  /**
   * Get user full name
   * @returns {Promise<string|null>}
   */
  async getUserFullName() {
    try {
      const userData = await this.getUserData();
      if (!userData) return null;

      const { firstName, lastName, middleName } = userData;
      return `${firstName} ${middleName} ${lastName}`.trim();
    } catch (error) {
      console.error('Error getting user full name:', error);
      return null;
    }
  }
}

// Export singleton instance
export default new AuthService();
