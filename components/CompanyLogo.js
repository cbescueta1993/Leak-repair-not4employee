import React from 'react';
import { View, Image, Text, StyleSheet } from 'react-native';

const CompanyLogo = ({
    withText = false,
    logoSize = 100,
    textSize = 24,
    textColor = '#1e3a8a',
    text = 'DCWD LEAK REPAIR APP',
    style,
    logoStyle
}) => {
    return (
        <View style={[styles.container, style]}>
            <Image
                source={require('../assets/images/logo-hdcwd-1.png')}
                style={[
                    styles.logo,
                    { width: logoSize, height: logoSize },
                    withText && styles.logoWithText,
                    logoStyle
                ]}
                resizeMode="contain"
            />

            {withText && (
                <Text style={[styles.title, { fontSize: textSize, color: textColor }]}>
                    {text}
                </Text>
            )}
        </View>
    );
};

const styles = StyleSheet.create({
    container: {
        alignItems: 'center',
        justifyContent: 'center',
    },
    logo: {
        // Base logo styles
    },
    logoWithText: {
        marginBottom: 16,
    },
    title: {
        fontWeight: '700',
        textAlign: 'center',
        letterSpacing: 1,
    },
});

export default CompanyLogo;