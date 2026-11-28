@echo off
REM Run all HacknPlan MCP test suites

echo ================================================================================
echo HacknPlan MCP Test Suite Runner
echo ================================================================================
echo.

echo [1/4] Building project...
call npm run build
if %ERRORLEVEL% NEQ 0 (
    echo ERROR: Build failed
    exit /b 1
)
echo.

echo [2/4] Running validation tests...
node test-validation.js
if %ERRORLEVEL% NEQ 0 (
    echo ERROR: Validation tests failed
    exit /b 1
)
echo.

echo [3/4] Running error message tests...
node test-error-messages.js
if %ERRORLEVEL% NEQ 0 (
    echo ERROR: Error message tests failed
    exit /b 1
)
echo.

echo [4/4] Running name resolution tests...
node test-name-resolution.js
if %ERRORLEVEL% NEQ 0 (
    echo ERROR: Name resolution tests failed
    exit /b 1
)
echo.

echo ================================================================================
echo All test suites passed successfully!
echo ================================================================================
