import AuthService from './AuthService';
import SecurityService from './SecurityService';

const API_BASE_URL = 'https://dev-api.davao-water.gov.ph/dcwd-gis/api/v1';

class ApiService {
  /**
   * Make an authenticated API request
   * @param {string} endpoint - API endpoint (without base URL)
   * @param {Object} options - Fetch options
   * @returns {Promise<Response>}
   */
  async makeRequest(endpoint, options = {}) {
    try {
      const isAuthenticated = await AuthService.isAuthenticated();

      if (!isAuthenticated) {
        throw new Error('User not authenticated');
      }

      const authHeaders = await AuthService.getAuthHeaders();

      const defaultOptions = {
        headers: {
          ...authHeaders,
          'Content-Type': 'application/json',
        },
      };

      const finalOptions = {
        ...defaultOptions,
        ...options,
        headers: {
          ...defaultOptions.headers,
          ...options.headers,
        },
      };

      const response = await fetch(`${API_BASE_URL}${endpoint}`, finalOptions);

      // Check if token is expired
      if (response.status === 401) {
        console.log('API returned 401, triggering logout');
        await AuthService.logout();
        throw new Error('Session expired. Please login again.');
      }

      return response;
    } catch (error) {
      console.error('API request error:', error);
      throw error;
    }
  }

  /**
   * GET request
   * @param {string} endpoint 
   * @param {Object} options 
   * @returns {Promise<Response>}
   */
  async get(endpoint, options = {}) {
    return this.makeRequest(endpoint, {
      ...options,
      method: 'GET',
    });
  }

  /**
   * POST request
   * @param {string} endpoint 
   * @param {Object} data 
   * @param {Object} options 
   * @returns {Promise<Response>}
   */
  async post(endpoint, data = null, options = {}) {
    return this.makeRequest(endpoint, {
      ...options,
      method: 'POST',
      body: data ? JSON.stringify(data) : undefined,
    });
  }

  /**
   * PUT request
   * @param {string} endpoint 
   * @param {Object} data 
   * @param {Object} options 
   * @returns {Promise<Response>}
   */
  async put(endpoint, data = null, options = {}) {
    return this.makeRequest(endpoint, {
      ...options,
      method: 'PUT',
      body: data ? JSON.stringify(data) : undefined,
    });
  }

  /**
   * DELETE request
   * @param {string} endpoint 
   * @param {Object} options 
   * @returns {Promise<Response>}
   */
  async delete(endpoint, options = {}) {
    return this.makeRequest(endpoint, {
      ...options,
      method: 'DELETE',
    });
  }

  /**
   * Upload file with authentication
   * @param {string} endpoint 
   * @param {FormData} formData 
   * @param {Object} options 
   * @returns {Promise<Response>}
   */
  async uploadFile(endpoint, formData, options = {}) {
    try {
      await SecurityService.assertDeviceIntegrity('file upload');
      const isAuthenticated = await AuthService.isAuthenticated();

      if (!isAuthenticated) {
        throw new Error('User not authenticated');
      }

      const authHeaders = await AuthService.getAuthHeaders();

      // Remove Content-Type for FormData (let browser set it with boundary)
      const { 'Content-Type': _, ...headersWithoutContentType } = authHeaders;

      const response = await fetch(`${API_BASE_URL}${endpoint}`, {
        ...options,
        method: 'POST',
        headers: {
          ...headersWithoutContentType,
          ...options.headers,
        },
        body: formData,
      });

      if (response.status === 401) {
        console.log('File upload API returned 401, triggering logout');
        await AuthService.logout();
        throw new Error('Session expired. Please login again.');
      }

      return response;
    } catch (error) {
      console.error('File upload error:', error);
      throw error;
    }
  }

  /**
   * Get assigned dispatch data for the current user
   * @returns {Promise<{success: boolean, data?: any, error?: string}>}
   */
  async getAssignedDispatch() {
    try {
      console.log('Getting assigned dispatch data...');
      const userId = await AuthService.getUserId();
      console.log('Retrieved user ID:', userId);

      if (!userId) {
        console.log('No user ID found, returning error');
        return {
          success: false,
          error: 'Unable to get user ID from token'
        };
      }

      console.log('Making API request to:', `/admin/Dispatch/assigned/${userId}`);
      const response = await this.get(`/admin/Dispatch/assigned/${userId}`);

      if (response.ok) {
        const result = await response.json();
        console.log('API response successful:', result);
        return {
          success: true,
          data: result.data || []
        };
      } else {
        const errorData = await response.text();
        console.log('API response error:', response.status, errorData);
        return {
          success: false,
          error: `API Error: ${response.status} - ${errorData}`
        };
      }
    } catch (error) {
      console.error('Error fetching assigned dispatch:', error);
      return {
        success: false,
        error: error.message || 'Failed to fetch assigned dispatch data'
      };
    }
  }

  /**
   * Submit repair details (Investigation Report)
   * @param {Object} repairData - Repair details data matching API structure
   * @param {Array} images - Array of image files
   * @returns {Promise<{success: boolean, data?: any, error?: string}>}
   */
  async submitRepairDetails(repairData, images = []) {
    try {
      console.log('========== SUBMITTING REPAIR DETAILS ==========');
      console.log('Repair Data:', JSON.stringify(repairData, null, 2));
      console.log('Images count:', images.length);

      const isAuthenticated = await AuthService.isAuthenticated();
      if (!isAuthenticated) {
        console.error('User not authenticated');
        throw new Error('User not authenticated');
      }

      const authHeaders = await AuthService.getAuthHeaders();
      console.log('Auth headers:', authHeaders);

      // Create FormData for multipart/form-data submission
      const formData = new FormData();

      // Add all repair data fields to FormData
      Object.keys(repairData).forEach(key => {
        if (repairData[key] !== null && repairData[key] !== undefined) {
          formData.append(key, repairData[key]);
          console.log(`Added field: ${key} = ${repairData[key]}`);
        }
      });

      // Add images to FormData
      images.forEach((image, index) => {
        if (image && image.uri) {
          const imageKey = `Image${index + 1}`;
          console.log(`Adding ${imageKey}:`, { uri: image.uri.substring(0, 50), type: image.type, name: image.name });

          // For React Native, we need to properly format the file object
          const imageFile = {
            uri: image.uri,
            type: image.type || 'image/jpeg',
            name: image.name || `repair_image_${index + 1}.jpg`,
          };

          formData.append(imageKey, imageFile);
        }
      });

      // Fill remaining image slots with empty strings if needed
      for (let i = images.length; i < 6; i++) {
        formData.append(`Image${i + 1}`, '');
        console.log(`Added empty Image${i + 1}`);
      }

      console.log('Sending request to:', `${API_BASE_URL}/admin/RepairDetails/SaveRepairDetails`);

      const response = await fetch(`${API_BASE_URL}/admin/RepairDetails/SaveRepairDetails`, {
        method: 'POST',
        headers: {
          ...authHeaders,
          'Content-Type': 'multipart/form-data',
        },
        body: formData,
      });

      console.log('Response status:', response.status);
      console.log('Response ok:', response.ok);

      if (response.status === 401) {
        console.log('API returned 401, triggering logout');
        await AuthService.logout();
        throw new Error('Session expired. Please login again.');
      }

      if (response.ok) {
        const result = await response.text(); // API returns text/plain
        console.log('✅ Repair details submitted successfully:', result);
        console.log('===============================================\n');
        return {
          success: true,
          data: result
        };
      } else {
        const errorData = await response.text();
        console.error('❌ Repair details submission error:', response.status, errorData);
        console.log('===============================================\n');
        return {
          success: false,
          error: `Submission failed: ${response.status} - ${errorData}`
        };
      }
    } catch (error) {
      console.error('Error submitting repair details:', error);
      return {
        success: false,
        error: error.message || 'Failed to submit repair details'
      };
    }
  }

  /**
   * Upload investigation report images
   * @param {string} reportId - Investigation report ID
   * @param {Array} images - Array of image objects {uri, type, name}
   * @returns {Promise<{success: boolean, data?: any, error?: string}>}
   */
  async uploadInvestigationImages(reportId, images) {
    try {
      console.log('Uploading investigation images...');

      const formData = new FormData();
      formData.append('reportId', reportId);

      images.forEach((image, index) => {
        formData.append(`images[${index}]`, {
          uri: image.uri,
          type: image.type || 'image/jpeg',
          name: image.name || `investigation_image_${index}.jpg`,
        });
      });

      const response = await this.uploadFile('/admin/Investigation/upload-images', formData);

      if (response.ok) {
        const result = await response.json();
        console.log('Investigation images uploaded successfully:', result);
        return {
          success: true,
          data: result
        };
      } else {
        const errorData = await response.text();
        console.error('Investigation image upload error:', response.status, errorData);
        return {
          success: false,
          error: `Image upload failed: ${response.status} - ${errorData}`
        };
      }
    } catch (error) {
      console.error('Error uploading investigation images:', error);
      return {
        success: false,
        error: error.message || 'Failed to upload investigation images'
      };
    }
  }

  /**
   * Get investigation report by ID
   * @param {string} reportId - Investigation report ID
   * @returns {Promise<{success: boolean, data?: any, error?: string}>}
   */
  async getInvestigationReport(reportId) {
    try {
      console.log('Fetching investigation report:', reportId);

      const response = await this.get(`/admin/Investigation/${reportId}`);

      if (response.ok) {
        const result = await response.json();
        console.log('Investigation report fetched successfully:', result);
        return {
          success: true,
          data: result.data
        };
      } else {
        const errorData = await response.text();
        console.error('Investigation report fetch error:', response.status, errorData);
        return {
          success: false,
          error: `Fetch failed: ${response.status} - ${errorData}`
        };
      }
    } catch (error) {
      console.error('Error fetching investigation report:', error);
      return {
        success: false,
        error: error.message || 'Failed to fetch investigation report'
      };
    }
  }

  /**
   * Update investigation report status
   * @param {string} reportId - Investigation report ID
   * @param {string} status - New status (draft, submitted, approved, etc.)
   * @returns {Promise<{success: boolean, data?: any, error?: string}>}
   */
  async updateInvestigationStatus(reportId, status) {
    try {
      console.log('Updating investigation report status:', reportId, status);

      const response = await this.put(`/admin/Investigation/${reportId}/status`, { status });

      if (response.ok) {
        const result = await response.json();
        console.log('Investigation report status updated successfully:', result);
        return {
          success: true,
          data: result
        };
      } else {
        const errorData = await response.text();
        console.error('Investigation status update error:', response.status, errorData);
        return {
          success: false,
          error: `Status update failed: ${response.status} - ${errorData}`
        };
      }
    } catch (error) {
      console.error('Error updating investigation status:', error);
      return {
        success: false,
        error: error.message || 'Failed to update investigation status'
      };
    }
  }
}

// Export singleton instance
export default new ApiService();
