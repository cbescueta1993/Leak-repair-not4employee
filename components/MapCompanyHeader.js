import React from 'react';
import { View, Image, Text, StyleSheet } from 'react-native';

const MapCompanyHeader = () => {
    return (
        <View style={styles.companyHeader}>
            <Image
                source={require('../assets/images/logo-hdcwd-1.png')}
                style={styles.companyLogo}
                resizeMode="contain"
            />
            <View style={styles.companyInfo}>
                <Text style={styles.companyTitle}>MOBILE GIS</Text>
                <Text style={styles.companySubtitle}>Davao City Water District</Text>
            </View>
        </View>
    );
};

const styles = StyleSheet.create({
    companyHeader: {
        position: 'absolute',
        top: 10,
        left: 10,
        zIndex: 999,
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 12,
    },
    companyLogo: {
        width: 70,
        height: 70,
    },
    companyInfo: {
        justifyContent: 'center',
        height: 70,
    },
    companyTitle: {
        fontSize: 28,
        fontWeight: 'bold',
        color: '#00076D',
        lineHeight: 33.6,
    },
    companySubtitle: {
        fontSize: 12,
        color: '#000000',
        lineHeight: 14.4,
    },
});

export default MapCompanyHeader;