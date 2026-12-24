<?php
// tests/proxy.test.php - Tests für proxy.php CORS Validation

class ProxyTest {
    private $proxyUrl = 'http://localhost/proxy.php';
    private $allowedOrigins = [
        'https://sebabahn.at',
        'https://www.sebabahn.at',
        'https://sebabahn.github.io',
        'http://localhost:8080',
        'http://localhost:3000',
    ];
    
    public function run() {
        echo "Running proxy.php CORS validation tests...\n\n";
        
        $testsPassed = 0;
        $testsTotal = 0;
        
        // Test 1: Allowed origin should return CORS header
        $testsTotal++;
        if ($this->testAllowedOrigin($this->allowedOrigins[0])) {
            echo "✓ Test 1 PASSED: Allowed origin returns CORS header\n";
            $testsPassed++;
        } else {
            echo "✗ Test 1 FAILED: Allowed origin should return CORS header\n";
        }
        
        // Test 2: Disallowed origin should NOT return CORS header
        $testsTotal++;
        if ($this->testDisallowedOrigin('https://evil.com')) {
            echo "✓ Test 2 PASSED: Disallowed origin does not return CORS header\n";
            $testsPassed++;
        } else {
            echo "✗ Test 2 FAILED: Disallowed origin should not return CORS header\n";
        }
        
        // Test 3: Null origin handling
        $testsTotal++;
        if ($this->testNullOrigin()) {
            echo "✓ Test 3 PASSED: Null origin handled correctly\n";
            $testsPassed++;
        } else {
            echo "✗ Test 3 FAILED: Null origin should be handled correctly\n";
        }
        
        // Test 4: All allowed origins work
        foreach ($this->allowedOrigins as $origin) {
            $testsTotal++;
            if ($this->testAllowedOrigin($origin)) {
                echo "✓ Test 4 PASSED: Origin '$origin' returns CORS header\n";
                $testsPassed++;
            } else {
                echo "✗ Test 4 FAILED: Origin '$origin' should return CORS header\n";
            }
        }
        
        // Test 5: Malformed origin
        $testsTotal++;
        if ($this->testMalformedOrigin('not-a-valid-origin')) {
            echo "✓ Test 5 PASSED: Malformed origin does not return CORS header\n";
            $testsPassed++;
        } else {
            echo "✗ Test 5 FAILED: Malformed origin should not return CORS header\n";
        }
        
        echo "\n" . str_repeat("=", 50) . "\n";
        echo "Results: $testsPassed/$testsTotal tests passed\n";
        
        return $testsPassed === $testsTotal;
    }
    
    private function testAllowedOrigin($origin) {
        $headers = $this->getRequestHeaders($origin);
        return isset($headers['Access-Control-Allow-Origin']) && 
               $headers['Access-Control-Allow-Origin'] === $origin;
    }
    
    private function testDisallowedOrigin($origin) {
        $headers = $this->getRequestHeaders($origin);
        return !isset($headers['Access-Control-Allow-Origin']) || 
               $headers['Access-Control-Allow-Origin'] !== $origin;
    }
    
    private function testNullOrigin() {
        $headers = $this->getRequestHeaders(null);
        return !isset($headers['Access-Control-Allow-Origin']) || 
               empty($headers['Access-Control-Allow-Origin']);
    }
    
    private function testMalformedOrigin($origin) {
        $headers = $this->getRequestHeaders($origin);
        return !isset($headers['Access-Control-Allow-Origin']) || 
               $headers['Access-Control-Allow-Origin'] !== $origin;
    }
    
    private function getRequestHeaders($origin) {
        $url = $this->proxyUrl;
        
        $contextOptions = [
            'http' => [
                'method' => 'GET',
                'timeout' => 5,
                'ignore_errors' => true,
            ]
        ];
        
        if ($origin !== null) {
            $contextOptions['http']['header'] = "Origin: $origin\r\n";
        }
        
        $context = stream_context_create($contextOptions);
        $file = @fopen($url, 'r', false, $context);
        $response = stream_get_contents($file);
        fclose($file);
        
        $headers = [];
        if (isset($http_response_header)) {
            foreach ($http_response_header as $header) {
                if (strpos($header, ':') !== false) {
                    list($key, $value) = explode(':', $header, 2);
                    $headers[trim($key)] = trim($value);
                }
            }
        }
        
        return $headers;
    }
}

// Run tests if executed directly
if (php_sapi_name() === 'cli') {
    $test = new ProxyTest();
    $success = $test->run();
    exit($success ? 0 : 1);
}