using DCCExpressHub.Net;
using DCCExpressHub.Net.CommandCenter;
using System.Diagnostics;
using System.IO;
using System.IO.Ports;
using System.Net;
using System.Net.Http;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Reflection;
using System.Text;
using System.Text.Json;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using Microsoft.Web.WebView2.Core;
using Microsoft.Win32;
using System.Runtime.InteropServices;
using System.Windows.Interop;
using System.Windows.Threading;



namespace DCCExpressHub.Desktop
{


    public partial class MainWindow : Window
    {
        private const int DWMWA_USE_IMMERSIVE_DARK_MODE = 20;

        [DllImport("dwmapi.dll")]
        private static extern int DwmSetWindowAttribute(
            IntPtr hwnd,
            int dwAttribute,
            ref int pvAttribute,
            int cbAttribute);


        private const string PidFileName = "dccexpresshub-backend.pid";

        private HubRuntime? _hub;
        private Process? _backend; // legacy helpers, no longer launched
        private readonly HttpClient _http = new() { Timeout = TimeSpan.FromMilliseconds(500) };
        private Mutex? _singleInstanceMutex;
        private DesktopSettings _settings = DesktopSettingsStore.Load();
        private bool _isFullscreen;
        private WindowStyle _previousWindowStyle;
        private WindowState _previousWindowState;
        private ResizeMode _previousResizeMode;
        private Rect _previousBounds;
        private bool _isClosing;
        private bool _backendExpectedStop;
        private bool _restartInProgress;
        private bool _closeApproved;
        private bool _closeDialogActive;
        private string? _backendShutdownToken;

        private bool _initializingSetup;
        private bool _setupBusy;
        private bool _firstLauncherRun;
        private enum CloseChoice
        {
            Cancel,
            PowerOffAndExit,
            ExitWithoutPowerOff,
            ExitAnyway
        }

        private int HubPort => _settings.HttpPort;
        private string HubUrl => $"http://127.0.0.1:{HubPort}";
        private string HubListenUrl =>
            _settings.RunMode == "server"
                ? $"http://0.0.0.0:{HubPort}"
                : $"http://127.0.0.1:{HubPort}";

        private string L(string key) =>
            DesktopLocalization.T(
                _settings.Language,
                key);

        private System.Windows.Controls.Button? RestartButton =>
            FindName("RestartBackendButton") as System.Windows.Controls.Button;

        public MainWindow()
        {
            // Set the native surface colour before WebView2 creates its first window.
            Environment.SetEnvironmentVariable("WEBVIEW2_DEFAULT_BACKGROUND_COLOR", "FF111827");
            InitializeComponent();

            SourceInitialized += (_, _) =>
            {
                EnableDarkTitleBar();
            };

            Loaded += OnLoaded;
            Closing += OnClosing;
        }

        private void EnableDarkTitleBar()
        {
            var hwnd =
                new WindowInteropHelper(this).Handle;

            if (hwnd == IntPtr.Zero)
                return;

            int enabled = 1;

            var result =
                DwmSetWindowAttribute(
                    hwnd,
                    DWMWA_USE_IMMERSIVE_DARK_MODE,
                    ref enabled,
                    Marshal.SizeOf<int>());

            // Régebbi Windows 10 build fallback.
            if (result != 0)
            {
                const int DWMWA_USE_IMMERSIVE_DARK_MODE_OLD = 19;

                DwmSetWindowAttribute(
                    hwnd,
                    DWMWA_USE_IMMERSIVE_DARK_MODE_OLD,
                    ref enabled,
                    Marshal.SizeOf<int>());
            }
        }

        private void OnLoaded(
            object sender,
            RoutedEventArgs e)
        {
            try
            {
                _singleInstanceMutex =
                    new Mutex(
                        true,
                        @"Local\DCCExpressHub.Desktop",
                        out bool createdNew);

                if (!createdNew)
                {
                    throw new InvalidOperationException(
                        L("alreadyRunning"));
                }

                _firstLauncherRun =
                    !DesktopSettingsStore.Exists;

                Browser.Visibility =
                    Visibility.Collapsed;

                StartupOverlay.Visibility =
                    Visibility.Visible;

                StartupText.Text =
                    L("checkingBackend");

                // No separate backend process is launched in embedded mode.

                InitializeSetupPanel();

                StartupOverlay.Visibility =
                    Visibility.Collapsed;

                SetupPanel.Visibility =
                    Visibility.Visible;
            }
            catch (Exception ex)
            {
                SetupPanel.Visibility =
                    Visibility.Collapsed;

                Browser.Visibility =
                    Visibility.Collapsed;

                StartupText.Text =
                    L("startupError") +
                    ex.Message;

                StartupOverlay.Visibility =
                    Visibility.Visible;
            }
        }

        private void InitializeSetupPanel()
        {
            _initializingSetup = true;

            _settings.Language =
                DesktopLocalization.NormalizeLanguage(
                    _settings.Language);

            VersionText.Text =
                $"v{GetHubVersion()}";

            TcpHostText.Text =
                _settings.TcpHost;

            TcpPortText.Text =
                _settings.TcpPort.ToString();

            RBusOffsetText.Text =
                _settings.RBusOffset.ToString();

            YaMoRcRBusOffsetText.Text =
                _settings.YaMoRcRBusOffset.ToString();

            YaMoRcLocoNetOffsetText.Text =
                _settings.YaMoRcLocoNetOffset.ToString();
            UseLocoNetCheckBox.IsChecked = _settings.UseLocoNet;

            HttpPortText.Text =
                _settings.HttpPort.ToString();

            WorkspaceText.Text =
                _settings.WorkspaceDirectory;

            LocalModeRadio.IsChecked =
                _settings.RunMode != "server";

            ServerModeRadio.IsChecked =
                _settings.RunMode == "server";

            RefreshSerialPorts(
                _settings.SerialPort);

            SelectLanguage(
                _settings.Language);

            ScaleCombo.SelectedValue = _settings.ModelScale is "TT" or "N" ? _settings.ModelScale : "H0";
            SelectProtocol(StationProfile.Resolve(_settings.StationModel, _settings.Protocol));

            _initializingSetup = false;

            ApplySetupLanguage();
            UpdateProtocolPanels();
            ValidationText.Text = "";
            HideTestResult();
        }

        private string SelectedProtocol => StationProfile.Protocol(SelectedModel);

        private string SelectedModel =>
            (ProtocolCombo.SelectedItem as ComboBoxItem)?
                .Tag?
                .ToString() ?? "";

        private string SelectedLanguage =>
            DesktopLocalization.NormalizeLanguage(
                (LanguageCombo.SelectedItem as ComboBoxItem)?
                    .Tag?
                    .ToString());

        private void SelectLanguage(
            string language)
        {
            var normalized =
                DesktopLocalization.NormalizeLanguage(
                    language);

            foreach (var item in
                     LanguageCombo.Items.OfType<ComboBoxItem>())
            {
                if (string.Equals(
                        item.Tag?.ToString() ?? "",
                        normalized,
                        StringComparison.OrdinalIgnoreCase))
                {
                    LanguageCombo.SelectedItem =
                        item;
                    return;
                }
            }

            LanguageCombo.SelectedIndex = 0;
        }

        private void LanguageCombo_SelectionChanged(
            object sender,
            SelectionChangedEventArgs e)
        {
            if (_initializingSetup)
                return;

            _settings.Language =
                SelectedLanguage;

            ApplySetupLanguage();

            ValidationText.Text = "";
            HideTestResult();
        }

        private void ApplySetupLanguage()
        {
            SubtitleText.Text =
                L("subtitle");

            LanguageLabelText.Text =
                L("language");

            ConnectionTitleText.Text =
                L("connectionTitle");

            ConnectionDescriptionText.Text =
                L("connectionDescription");

            ScaleLabelText.Text = L("modelScale");
            ProtocolLabelText.Text =
                L("protocol");

            ProtocolChooseItem.Content =
                L("choose");

            TcpHostLabelText.Text =
                L("tcpHost");

            TcpPortLabelText.Text =
                $"{L("port")} ({GetDefaultCommandPort(SelectedProtocol)})";

            RBusOffsetLabelText.Text =
                L("rBusOffset");

            RBusOffsetDescriptionText.Text =
                L("rBusOffsetDescription");

            YaMoRcRBusOffsetLabelText.Text =
                L("yamorcRBusOffset");

            YaMoRcRBusOffsetDescriptionText.Text =
                L("yamorcRBusOffsetDescription");

            YaMoRcLocoNetOffsetLabelText.Text =
                L("yamorcLocoNetOffset");

            YaMoRcLocoNetOffsetDescriptionText.Text =
                L("yamorcLocoNetOffsetDescription");

            SerialPortLabelText.Text =
                L("serialPort");

            RefreshSerialButton.Content =
                L("refresh");

            TestButton.Content =
                SelectedProtocol == "yamorc7010"
                    ? L("testZ21Connection")
                    : L("testConnection");

            LocoNetTestButton.Content =
                L("testLocoNetConnection");

            YaMoRcHelpTitleText.Text =
                L("yamorcHelpTitle");

            YaMoRcHelpText.Text =
                L("yamorcHelp");

            WebServerTitleText.Text =
                L("webServerTitle");

            WebServerDescriptionText.Text =
                L("webServerDescription");

            LocalModeRadio.Content =
                L("localMode");

            ServerModeRadio.Content =
                L("serverMode");

            HttpPortLabelText.Text =
                $"{L("httpPort")} ({DesktopSettings.DefaultHttpPort})";

            WorkspaceTitleText.Text =
                L("workspaceTitle");

            WorkspaceDescriptionText.Text =
                L("workspaceDescription");

            BrowseWorkspaceButton.Content =
                L("browse");

            FooterHintText.Text =
                L("footerHint");

            SetupCancelButton.Content =
                L("cancel");

            StartBackendButton.Content =
                L("okStart");

        }

        private void SelectProtocol(
            string protocol)
        {
            // Preserve previously saved combined Z21/LocoNet profiles,
            // but keep the old Z21 controller separate from native LocoNet.
            LegacyCombinedProtocolItem.Visibility =
                protocol == "yamorc7010"
                    ? Visibility.Visible
                    : Visibility.Collapsed;

            foreach (var item in
                     ProtocolCombo.Items.OfType<ComboBoxItem>())
            {
                if (string.Equals(
                        item.Tag?.ToString() ?? "",
                        protocol,
                        StringComparison.OrdinalIgnoreCase))
                {
                    ProtocolCombo.SelectedItem =
                        item;
                    return;
                }
            }

            ProtocolCombo.SelectedIndex = 0;
        }

        private void ProtocolCombo_SelectionChanged(
            object sender,
            SelectionChangedEventArgs e)
        {
            if (!_initializingSetup)
            {
                var portText =
                    TcpPortText.Text.Trim();

                if (SelectedProtocol is "z21" or "yamorc7010" &&
                    portText is "2560" or "1234")
                {
                    TcpPortText.Text = "21105";
                }
                else if (SelectedProtocol == "loconet" &&
                         portText is "21105" or "2560")
                {
                    TcpPortText.Text = "1234";
                }
                else if (SelectedProtocol == "tcp" &&
                         portText is "21105" or "1234")
                {
                    TcpPortText.Text = "2560";
                }
            }

            UpdateProtocolPanels();
            if (!_initializingSetup &&
                SelectedProtocol == "loconet-serial" &&
                _settings.Protocol != "loconet-serial" &&
                SerialPort.GetPortNames().Contains("COM16", StringComparer.OrdinalIgnoreCase))
                SerialPortCombo.Text = "COM16";
            HideTestResult();
        }

        private static int GetDefaultCommandPort(string protocol) =>
            protocol switch
            {
                "z21" or "yamorc7010" => 21105,
                "loconet" => 1234,
                "loconet-serial" => 0,
                _ => 2560
            };

        private void UpdateProtocolPanels()
        {
            var protocol =
                SelectedProtocol;

            TcpPortLabelText.Text =
                $"{L("port")} ({GetDefaultCommandPort(protocol)})";

            TcpPanel.Visibility =
                protocol is "tcp" or "z21" or "yamorc7010" or "loconet"
                    ? Visibility.Visible
                    : Visibility.Collapsed;

            SerialPanel.Visibility =
                protocol is "serial" or "loconet-serial"
                    ? Visibility.Visible
                    : Visibility.Collapsed;

            SerialPortLabelText.Text = protocol == "loconet-serial"
                ? "LocoNet USB COM port"
                : L("serialPort");

            RBusOffsetPanel.Visibility =
                protocol == "z21"
                    ? Visibility.Visible
                    : Visibility.Collapsed;

            UseLocoNetCheckBox.Visibility =
                protocol == "yamorc7010" ? Visibility.Visible : Visibility.Collapsed;

            YaMoRcOffsetsPanel.Visibility =
                protocol is "yamorc7010" or "loconet" or "loconet-serial"
                    ? Visibility.Visible
                    : Visibility.Collapsed;

            var isYaMoRc =
                protocol == "yamorc7010";

            TestButton.Content =
                isYaMoRc
                    ? L("testZ21Connection")
                    : L("testConnection");

            TestButton.IsEnabled =
                !_setupBusy &&
                protocol is "tcp" or "serial" or "z21" or "yamorc7010" or "loconet" or "loconet-serial";

            LocoNetTestButton.Content =
                L("testLocoNetConnection");

            LocoNetTestButton.Visibility =
                isYaMoRc
                    ? Visibility.Visible
                    : Visibility.Collapsed;

            LocoNetTestButton.IsEnabled =
                !_setupBusy &&
                isYaMoRc;

            YaMoRcHelpPanel.Visibility =
                isYaMoRc
                    ? Visibility.Visible
                    : Visibility.Collapsed;
        }

        private void RefreshSerialButton_Click(
            object sender,
            RoutedEventArgs e)
        {
            RefreshSerialPorts(
                SerialPortCombo.Text);
        }

        private void RefreshSerialPorts(
            string? preferred)
        {
            var selected =
                string.IsNullOrWhiteSpace(
                    preferred)
                    ? SerialPortCombo.Text
                    : preferred;

            var ports =
                SerialPort
                    .GetPortNames()
                    .OrderBy(
                        port => port,
                        StringComparer.OrdinalIgnoreCase)
                    .ToArray();

            SerialPortCombo.Items.Clear();

            foreach (var port in ports)
                SerialPortCombo.Items.Add(port);

            if (!string.IsNullOrWhiteSpace(
                    selected))
            {
                SerialPortCombo.Text =
                    selected;
            }
            else if (ports.Length > 0)
            {
                SerialPortCombo.SelectedIndex = 0;
            }
        }

        private void BrowseWorkspaceButton_Click(
            object sender,
            RoutedEventArgs e)
        {
            var dialog =
                new OpenFolderDialog
                {
                    Title = L("folderDialogTitle"),
                    Multiselect = false
                };

            try
            {
                var current =
                    Path.GetFullPath(
                        Environment
                            .ExpandEnvironmentVariables(
                                WorkspaceText.Text.Trim()));

                if (Directory.Exists(current))
                    dialog.InitialDirectory = current;
            }
            catch
            {
            }

            if (dialog.ShowDialog(this) == true)
            {
                WorkspaceText.Text =
                    dialog.FolderName;
            }
        }

        private async void TestButton_Click(
            object sender,
            RoutedEventArgs e)
        {
            if (_setupBusy)
                return;

            if (!TryReadSettings(
                    out var testSettings,
                    out var error,
                    validateWorkspace: false))
            {
                ShowValidation(error);
                return;
            }

            ValidationText.Text = "";
            TestButton.IsEnabled = false;
            LocoNetTestButton.IsEnabled = false;

            ShowTestResult(
                L("testing"),
                success: null);

            try
            {
                TestResult result =
                    testSettings.Protocol switch
                    {
                        "tcp" =>
                            await TestTcpAsync(
                                testSettings),

                        "z21" =>
                            await TestZ21Async(
                                testSettings),

                        "yamorc7010" =>
                            await TestZ21Async(
                                testSettings),

                        "loconet" =>
                            await TestLocoNetTcpAsync(testSettings),

                        "loconet-serial" =>
                            await TestLocoNetSerialAsync(testSettings),

                        _ =>
                            await TestSerialAsync(
                                testSettings)
                    };

                ShowTestResult(
                    result.Message,
                    result.Ok);
            }
            catch (Exception ex)
            {
                ShowTestResult(
                    L("failed") +
                    ex.Message,
                    false);
            }
            finally
            {
                UpdateProtocolPanels();
            }
        }

        private async void LocoNetTestButton_Click(
            object sender,
            RoutedEventArgs e)
        {
            if (_setupBusy ||
                SelectedProtocol != "yamorc7010")
            {
                return;
            }

            if (!TryReadSettings(
                    out var testSettings,
                    out var error,
                    validateWorkspace: false))
            {
                ShowValidation(error);
                return;
            }

            ValidationText.Text = "";
            TestButton.IsEnabled = false;
            LocoNetTestButton.IsEnabled = false;

            ShowTestResult(
                L("testing"),
                success: null);

            try
            {
                var result =
                    await TestYaMoRcLocoNetAsync(
                        testSettings);

                ShowTestResult(
                    result.Message,
                    result.Ok);
            }
            catch (Exception ex)
            {
                ShowTestResult(
                    L("failed") +
                    ex.Message,
                    false);
            }
            finally
            {
                UpdateProtocolPanels();
            }
        }

        private static async Task<TestResult> TestLocoNetTcpAsync(DesktopSettings settings)
        {
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(3));
            using var client = new TcpClient();
            await client.ConnectAsync(settings.TcpHost, settings.TcpPort, timeout.Token);
            return new TestResult(true,
                $"LocoNet TCP reachable at {settings.TcpHost}:{settings.TcpPort} (connection only).");
        }

        private static Task<TestResult> TestLocoNetSerialAsync(DesktopSettings settings)
        {
            // Passive protocol test: never send DCC-EX text to a LocoNet port,
            // and do not issue track-power or turnout commands during testing.
            return Task.Run(() =>
            {
                using var port = new SerialPort(
                    settings.SerialPort, settings.SerialBaudRate,
                    Parity.None, 8, StopBits.One)
                {
                    Handshake = Handshake.None,
                    ReadTimeout = 250,
                    WriteTimeout = 1000,
                    DtrEnable = false,
                    RtsEnable = false
                };

                try
                {
                    port.Open();
                }
                catch (UnauthorizedAccessException ex)
                {
                    return new TestResult(false,
                        $"LOCONET SERIAL TEST FAILED · {settings.SerialPort}: access denied / port in use. " +
                        $"Close YaMoRC Config, JMRI, TrainController and any running HUB backend that may hold this COM port. Details: {ex.Message}");
                }
                catch (IOException ex)
                {
                    return new TestResult(false,
                        $"LOCONET SERIAL TEST FAILED · {settings.SerialPort}: Windows serial I/O error. " +
                        $"Check the USB cable and port driver. Details: {ex.Message}");
                }
                catch (ArgumentException ex)
                {
                    return new TestResult(false,
                        $"LOCONET SERIAL TEST FAILED · invalid serial port {settings.SerialPort}: {ex.Message}");
                }
                catch (InvalidOperationException ex)
                {
                    return new TestResult(false,
                        $"LOCONET SERIAL TEST FAILED · {settings.SerialPort}: {ex.Message}");
                }
                var deadline = DateTime.UtcNow.AddMilliseconds(1700);
                var packet = new byte[128];
                int packetLength = 0;
                int expected = 0;
                int rawBytes = 0;

                while (DateTime.UtcNow < deadline)
                {
                    int value;
                    try { value = port.ReadByte(); }
                    catch (TimeoutException) { continue; }
                    if (value < 0) continue;
                    rawBytes++;

                    if ((value & 0x80) != 0)
                    {
                        packet[0] = (byte)value;
                        packetLength = 1;
                        expected = (value & 0x60) == 0x60
                            ? 0 : ((value & 0x60) >> 4) + 2;
                    }
                    else if (packetLength != 0 && packetLength < packet.Length)
                        packet[packetLength++] = (byte)value;
                    else
                    {
                        packetLength = 0;
                        expected = 0;
                        continue;
                    }

                    if (packetLength == 2 && expected == 0) expected = packet[1];
                    if (expected > packet.Length || (packetLength > 1 && expected < 2))
                    {
                        packetLength = 0;
                        expected = 0;
                        continue;
                    }

                    if (expected > 0 && packetLength == expected)
                    {
                        byte checksum = 0;
                        for (int i = 0; i < packetLength; i++) checksum ^= packet[i];
                        if (checksum == 0xFF)
                            return new TestResult(true,
                                $"LocoNet Serial {settings.SerialPort}: opened and valid LocoNet frame received (0x{packet[0]:X2}).");
                        packetLength = 0;
                        expected = 0;
                    }
                }

                return new TestResult(true, rawBytes == 0
                    ? $"COM PORT OK · {settings.SerialPort} opened at {settings.SerialBaudRate} baud. No LocoNet traffic observed; packet protocol NOT verified. Trigger a sensor and retry."
                    : $"COM PORT OK · {settings.SerialPort} opened at {settings.SerialBaudRate} baud; {rawBytes} bytes read but no valid LocoNet checksum. Packet protocol NOT verified; check baud rate and framing.");
            });
        }

        private async Task<TestResult> TestTcpAsync(
            DesktopSettings settings)
        {
            using var timeout =
                new CancellationTokenSource(
                    TimeSpan.FromSeconds(3));

            using var client =
                new TcpClient
                {
                    NoDelay = true
                };

            await client.ConnectAsync(
                settings.TcpHost,
                settings.TcpPort,
                timeout.Token);

            using var stream =
                client.GetStream();

            await stream.WriteAsync(
                Encoding.ASCII.GetBytes("<#>"),
                timeout.Token);

            var reply =
                await ReadHeartbeatAsync(
                    stream,
                    timeout.Token);

            return reply is null
                ? new TestResult(
                    false,
                    L("tcpNoHeartbeat"))
                : new TestResult(
                    true,
                    L("dccReachable") + reply);
        }

        private async Task<TestResult> TestZ21Async(
            DesktopSettings settings)
        {
            using var timeout =
                new CancellationTokenSource(
                    TimeSpan.FromSeconds(3));

            IPAddress? address;

            if (IPAddress.TryParse(
                    settings.TcpHost,
                    out var literal))
            {
                address = literal;
            }
            else
            {
                var addresses =
                    await Dns.GetHostAddressesAsync(
                        settings.TcpHost,
                        timeout.Token);

                address =
                    addresses.FirstOrDefault(
                        x =>
                            x.AddressFamily ==
                            AddressFamily.InterNetwork) ??
                    addresses.FirstOrDefault();
            }

            if (address is null)
            {
                return new TestResult(
                    false,
                    "Z21 host could not be resolved.");
            }

            using var udp =
                new UdpClient(
                    address.AddressFamily);

            udp.Connect(
                new IPEndPoint(
                    address,
                    settings.TcpPort));

            // LAN_SYSTEMSTATE_GETDATA:
            // DataLen=4, Header=0x0085.
            var request =
                new byte[]
                {
                    0x04,
                    0x00,
                    0x85,
                    0x00
                };

            await udp.SendAsync(
                request,
                request.Length);

            while (!timeout.IsCancellationRequested)
            {
                UdpReceiveResult datagram;

                try
                {
                    datagram =
                        await udp.ReceiveAsync(
                            timeout.Token);
                }
                catch (OperationCanceledException)
                    when (timeout.IsCancellationRequested)
                {
                    break;
                }

                var buffer =
                    datagram.Buffer;

                var offset = 0;

                while (offset + 4 <= buffer.Length)
                {
                    var dataLen =
                        buffer[offset] |
                        (
                            buffer[offset + 1]
                            << 8
                        );

                    if (dataLen < 4 ||
                        offset + dataLen >
                        buffer.Length)
                    {
                        break;
                    }

                    var header =
                        buffer[offset + 2] |
                        (
                            buffer[offset + 3]
                            << 8
                        );

                    if (header == 0x0084)
                    {
                        return new TestResult(
                            true,
                            $"Z21 reachable on {settings.TcpHost}:{settings.TcpPort} UDP.");
                    }

                    offset += dataLen;
                }
            }

            return new TestResult(
                false,
                "Z21 did not answer the LAN system-state request.");
        }

        private async Task<TestResult> TestYaMoRcLocoNetAsync(
            DesktopSettings settings)
        {
            using var timeout =
                new CancellationTokenSource(
                    TimeSpan.FromSeconds(3));

            using var client =
                new TcpClient
                {
                    NoDelay = true
                };

            try
            {
                await client.ConnectAsync(
                    settings.TcpHost,
                    1234,
                    timeout.Token);
            }
            catch (OperationCanceledException)
                when (timeout.IsCancellationRequested)
            {
                return new TestResult(
                    false,
                    "YaMoRC LocoNet LBServer TCP/1234 connection timed out.");
            }
            catch (Exception ex)
            {
                return new TestResult(
                    false,
                    $"YaMoRC LocoNet LBServer TCP/1234 is not reachable: {ex.Message}");
            }

            using var stream =
                client.GetStream();

            using var reader =
                new StreamReader(
                    stream,
                    Encoding.ASCII,
                    false,
                    1024,
                    leaveOpen: true);

            try
            {
                var line =
                    await reader.ReadLineAsync(
                        timeout.Token);

                if (
                    line is not null &&
                    line.StartsWith(
                        "VERSION ",
                        StringComparison.OrdinalIgnoreCase)
                )
                {
                    return new TestResult(
                        true,
                        $"YaMoRC LocoNet LBServer reachable on {settings.TcpHost}:1234 · {line}");
                }

                return new TestResult(
                    true,
                    $"YaMoRC LocoNet LBServer reachable on {settings.TcpHost}:1234.");
            }
            catch (OperationCanceledException)
            {
                // A quiet LocoNet bus may not produce a line during the probe.
                // The accepted TCP connection still proves the LBServer service
                // is reachable; bus traffic is shown separately at runtime.
                return new TestResult(
                    true,
                    $"YaMoRC LocoNet LBServer reachable on {settings.TcpHost}:1234.");
            }
        }

        private static async Task<string?> ReadHeartbeatAsync(
            Stream stream,
            CancellationToken ct)
        {
            var buffer = new byte[512];
            var frame = new StringBuilder();
            bool inside = false;

            while (!ct.IsCancellationRequested)
            {
                int count =
                    await stream.ReadAsync(
                        buffer,
                        ct);

                if (count <= 0)
                    return null;

                for (int i = 0;
                     i < count;
                     i++)
                {
                    var c =
                        (char)buffer[i];

                    if (!inside)
                    {
                        if (c == '<')
                        {
                            inside = true;
                            frame.Clear();
                            frame.Append(c);
                        }

                        continue;
                    }

                    if (c == '<')
                    {
                        frame.Clear();
                        frame.Append(c);
                        continue;
                    }

                    frame.Append(c);

                    if (c != '>')
                        continue;

                    inside = false;

                    var reply =
                        frame.ToString();

                    frame.Clear();

                    if (reply.StartsWith(
                            "<#",
                            StringComparison.Ordinal))
                    {
                        return reply;
                    }
                }
            }

            return null;
        }

        private Task<TestResult> TestSerialAsync(
            DesktopSettings settings)
        {
            var language =
                _settings.Language;

            return Task.Run(
                () =>
                {
                    using var port =
                        new SerialPort(
                            settings.SerialPort,
                            115200,
                            Parity.None,
                            8,
                            StopBits.One)
                        {
                            Handshake = Handshake.None,
                            ReadTimeout = 250,
                            WriteTimeout = 2000,
                            DtrEnable = false,
                            RtsEnable = false
                        };

                    port.Open();

                    // Keep the startup test aligned with the backend's stable
                    // Serial transport: allow USB CDC / Arduino-class boards to
                    // settle after opening before the first DCC-EX command.
                    Thread.Sleep(1200);

                    try
                    {
                        port.DiscardInBuffer();
                        port.DiscardOutBuffer();
                    }
                    catch
                    {
                    }

                    port.Write("<#>");

                    var deadline =
                        DateTime.UtcNow
                            .AddSeconds(3);

                    var frame =
                        new StringBuilder();

                    bool inside = false;

                    while (DateTime.UtcNow < deadline)
                    {
                        try
                        {
                            int value =
                                port.ReadByte();

                            if (value < 0)
                                continue;

                            char c =
                                (char)value;

                            if (!inside)
                            {
                                if (c == '<')
                                {
                                    inside = true;
                                    frame.Clear();
                                    frame.Append(c);
                                }

                                continue;
                            }

                            if (c == '<')
                            {
                                frame.Clear();
                                frame.Append(c);
                                continue;
                            }

                            frame.Append(c);

                            if (c != '>')
                                continue;

                            inside = false;

                            var reply =
                                frame.ToString();

                            frame.Clear();

                            if (reply.StartsWith(
                                    "<#",
                                    StringComparison.Ordinal))
                            {
                                return new TestResult(
                                    true,
                                    DesktopLocalization.T(
                                        language,
                                        "dccReachable") +
                                    reply);
                            }
                        }
                        catch (TimeoutException)
                        {
                        }
                    }

                    return new TestResult(
                        false,
                        DesktopLocalization.T(
                            language,
                            "serialNoHeartbeat"));
                });
        }

        private bool TryReadSettings(
            out DesktopSettings settings,
            out string error,
            bool validateWorkspace)
        {
            settings =
                _settings.Clone();

            settings.Language =
                SelectedLanguage;

            error = "";

            var protocol =
                SelectedProtocol;

            if (protocol is not
                ("tcp" or "serial" or "z21" or "yamorc7010" or "loconet" or "loconet-serial"))
            {
                error =
                    L("validationChooseProtocol");
                return false;
            }

            if (!int.TryParse(
                    HttpPortText.Text.Trim(),
                    out var httpPort) ||
                httpPort is < 1 or > 65535)
            {
                error =
                    L("validationHttpPort");
                return false;
            }

            settings.ModelScale = ScaleCombo.SelectedValue as string ?? "H0";
            settings.StationModel = SelectedModel;
            settings.Protocol = protocol;
            settings.HttpPort = httpPort;
            settings.RunMode =
                ServerModeRadio.IsChecked == true
                    ? "server"
                    : "local";

            if (protocol is "tcp" or "z21" or "yamorc7010" or "loconet")
            {
                var host =
                    TcpHostText.Text.Trim();

                if (host.Length == 0 ||
                    host.Any(char.IsWhiteSpace))
                {
                    error =
                        L("validationTcpHost");
                    return false;
                }

                if (!int.TryParse(
                        TcpPortText.Text.Trim(),
                        out var port) ||
                    port is < 1 or > 65535)
                {
                    error =
                        L("validationTcpPort");
                    return false;
                }

                settings.TcpHost = host;
                settings.TcpPort = port;

                if (protocol == "z21")
                {
                    if (
                        !int.TryParse(
                            RBusOffsetText.Text.Trim(),
                            out var rBusOffset) ||
                        rBusOffset is < 0 or > 65375
                    )
                    {
                        error =
                            L("validationRBusOffset");
                        return false;
                    }

                    settings.RBusOffset =
                        rBusOffset;
                }

            }
            else
            {
                var serialPort =
                    SerialPortCombo.Text.Trim();

                if (serialPort.Length == 0)
                {
                    error =
                        L("validationSerialPort");
                    return false;
                }

                settings.SerialPort =
                    serialPort;

                settings.SerialBaudRate =
                    115200;
            }

            // Native LocoNet TCP and Serial must use the same sensor-address
            // mapping as the existing combined YaMoRC profile.
            if (protocol is "yamorc7010" or "loconet" or "loconet-serial")
            {
                if (!int.TryParse(
                        YaMoRcRBusOffsetText.Text.Trim(),
                        out var yaMoRcRBusOffset) ||
                    yaMoRcRBusOffset is < 0 or > 65375)
                {
                    error = L("validationYaMoRcRBusOffset");
                    return false;
                }

                if (!int.TryParse(
                        YaMoRcLocoNetOffsetText.Text.Trim(),
                        out var locoNetOffset) ||
                    locoNetOffset is < 0 or > 61439)
                {
                    error = L("validationYaMoRcLocoNetOffset");
                    return false;
                }

                settings.YaMoRcRBusOffset = yaMoRcRBusOffset;
                settings.YaMoRcLocoNetOffset = locoNetOffset;
                if (protocol == "yamorc7010")
                    settings.UseLocoNet = UseLocoNetCheckBox.IsChecked == true;
            }

            if (validateWorkspace)
            {
                var workspace =
                    WorkspaceText.Text.Trim();

                if (workspace.Length == 0)
                {
                    error =
                        L("validationWorkspace");
                    return false;
                }

                try
                {
                    workspace =
                        Path.GetFullPath(
                            Environment
                                .ExpandEnvironmentVariables(
                                    workspace));

                    var appBase =
                        Path.GetFullPath(
                            AppContext.BaseDirectory)
                            .TrimEnd(
                                Path.DirectorySeparatorChar,
                                Path.AltDirectorySeparatorChar);

                    var normalizedWorkspace =
                        workspace.TrimEnd(
                            Path.DirectorySeparatorChar,
                            Path.AltDirectorySeparatorChar);

                    if (
                        string.Equals(
                            normalizedWorkspace,
                            appBase,
                            StringComparison.OrdinalIgnoreCase) ||
                        normalizedWorkspace.StartsWith(
                            appBase +
                            Path.DirectorySeparatorChar,
                            StringComparison.OrdinalIgnoreCase)
                    )
                    {
                        error =
                            L("validationWorkspaceInBuild");
                        return false;
                    }

                    Directory.CreateDirectory(
                        workspace);
                }
                catch (Exception ex)
                {
                    error =
                        L("validationWorkspaceInvalid") +
                        ex.Message;
                    return false;
                }

                settings.WorkspaceDirectory =
                    workspace;
            }

            return true;
        }

        private void ShowValidation(
            string message)
        {
            ValidationText.Text =
                message;
        }

        private void HideTestResult()
        {
            TestStatusBorder.Visibility =
                Visibility.Collapsed;
        }

        private void ShowTestResult(
            string message,
            bool? success)
        {
            TestStatusText.Text =
                message;

            if (success == true)
            {
                TestStatusBorder.Background =
                    new SolidColorBrush(
                        Color.FromRgb(
                            20,
                            83,
                            45));

                TestStatusBorder.BorderBrush =
                    new SolidColorBrush(
                        Color.FromRgb(
                            34,
                            197,
                            94));

                TestStatusText.Foreground =
                    new SolidColorBrush(
                        Color.FromRgb(
                            187,
                            247,
                            208));
            }
            else if (success == false)
            {
                TestStatusBorder.Background =
                    new SolidColorBrush(
                        Color.FromRgb(
                            76,
                            29,
                            35));

                TestStatusBorder.BorderBrush =
                    new SolidColorBrush(
                        Color.FromRgb(
                            244,
                            63,
                            94));

                TestStatusText.Foreground =
                    new SolidColorBrush(
                        Color.FromRgb(
                            254,
                            205,
                            211));
            }
            else
            {
                TestStatusBorder.Background =
                    new SolidColorBrush(
                        Color.FromRgb(
                            16,
                            36,
                            58));

                TestStatusBorder.BorderBrush =
                    new SolidColorBrush(
                        Color.FromRgb(
                            40,
                            81,
                            114));

                TestStatusText.Foreground =
                    new SolidColorBrush(
                        Color.FromRgb(
                            186,
                            230,
                            253));
            }

            TestStatusBorder.Visibility =
                Visibility.Visible;
        }

        private void SetSetupBusy(
            bool busy)
        {
            _setupBusy = busy;

            ScaleCombo.IsEnabled = !busy;
            ProtocolCombo.IsEnabled = !busy;
            LanguageCombo.IsEnabled = !busy;
            TcpHostText.IsEnabled = !busy;
            TcpPortText.IsEnabled = !busy;
            RBusOffsetText.IsEnabled = !busy;
            YaMoRcRBusOffsetText.IsEnabled = !busy;
            YaMoRcLocoNetOffsetText.IsEnabled = !busy;
            UseLocoNetCheckBox.IsEnabled = !busy;
            SerialPortCombo.IsEnabled = !busy;
            RefreshSerialButton.IsEnabled = !busy;
            LocalModeRadio.IsEnabled = !busy;
            ServerModeRadio.IsEnabled = !busy;
            HttpPortText.IsEnabled = !busy;
            WorkspaceText.IsEnabled = !busy;
            BrowseWorkspaceButton.IsEnabled = !busy;
            SetupCancelButton.IsEnabled = !busy;
            StartBackendButton.IsEnabled = !busy;
            LocoNetTestButton.IsEnabled = !busy;

            UpdateProtocolPanels();
        }

        private void SetupCancelButton_Click(
            object sender,
            RoutedEventArgs e)
        {
            if (_setupBusy)
                return;

            Close();
        }

        private async void StartBackendButton_Click(
            object sender,
            RoutedEventArgs e)
        {
            if (_setupBusy ||
                _isClosing)
            {
                return;
            }

            if (!TryReadSettings(
                    out var next,
                    out var error,
                    validateWorkspace: true))
            {
                ShowValidation(error);
                return;
            }

            next.Language =
                SelectedLanguage;

            _settings = next;

            DesktopSettingsStore.Save(
                _settings);

            UpdateWindowTitle();

            if (!IsHubPortAvailable(
                    out var portError))
            {
                ShowValidation(
                    portError);
                return;
            }

            SetSetupBusy(true);
            ValidationText.Text = "";

            SetupPanel.Visibility =
                Visibility.Collapsed;

            Browser.Visibility =
                Visibility.Collapsed;

            StartupOverlay.Visibility =
                Visibility.Visible;

            try
            {
                StartupText.Text =
                    L("preparingWorkspace");

                PrepareWorkspace(
                    _firstLauncherRun);

                _firstLauncherRun = false;

                if (!IsWebView2RuntimeAvailable())
                {
                    throw new InvalidOperationException(
                        L("webView2RuntimeMissing"));
                }

                StartupText.Text =
                    L("startingBackend");

                await StartBackendAsync();

                await WaitForBackendAsync(
                    TimeSpan.FromSeconds(20));

                StartupText.Text =
                    L("loadingWebUi");

                await LoadHomeAsync();

                RestartBackendButton.Visibility =
                    Visibility.Collapsed;

                StartupOverlay.Visibility =
                    Visibility.Collapsed;

                SetupPanel.Visibility =
                    Visibility.Collapsed;

                Browser.Visibility =
                    Visibility.Visible;
            }
            catch (Exception ex)
            {
                var stage = StartupText.Text;
                AppendServerLog("HUB", $"{stage} (0x{ex.HResult:X8}) {ex}");
                await StopBackendAsync();

                Browser.Visibility =
                    Visibility.Collapsed;

                StartupOverlay.Visibility =
                    Visibility.Collapsed;

                SetupPanel.Visibility =
                    Visibility.Visible;

                ShowValidation(
                    L("startupError") +
                    stage + " " + ex.Message);
            }
            finally
            {
                SetSetupBusy(false);
            }
        }

        private void OpenDocumentation(object? sender, CoreWebView2NewWindowRequestedEventArgs e)
        {
            const string guide = "https://dccexpress.github.io/DCCExpressHubWeb/guide.html?lang=";
            if (!e.IsUserInitiated || (e.Uri != guide + "hu" && e.Uri != guide + "en" && e.Uri != guide + "de"))
                return;

            try
            {
                using var browser = Process.Start(new ProcessStartInfo(e.Uri) { UseShellExecute = true });
                e.Handled = true;
            }
            catch (Exception ex) when (ex is System.ComponentModel.Win32Exception or InvalidOperationException)
            {
                // Leave the request unhandled so WebView2 can still open the guide.
                AppendServerLog("HUB", ex.Message);
            }
        }

        private async Task LoadHomeAsync()
        {
            // A WPF WebView2 owns a native child window. A sibling overlay alone
            // cannot cover it. Hidden keeps the final layout size while loading.
            Browser.Visibility = Visibility.Hidden;
            await Browser.EnsureCoreWebView2Async();
            var core = Browser.CoreWebView2
                ?? throw new InvalidOperationException(L("webView2InitializationFailed"));
            core.Settings.AreDevToolsEnabled = true;
            core.Settings.AreDefaultContextMenusEnabled = true;
            core.NewWindowRequested -= OpenDocumentation;
            core.NewWindowRequested += OpenDocumentation;

            var home = HubUrl + "/";
            var loaded = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            ulong? navigation = null;
            void Starting(object? sender, CoreWebView2NavigationStartingEventArgs e)
            {
                if (e.Uri == home) navigation = e.NavigationId;
            }
            void Completed(object? sender, CoreWebView2NavigationCompletedEventArgs e)
            {
                if (navigation != e.NavigationId) return;
                if (e.IsSuccess) loaded.TrySetResult();
                else loaded.TrySetException(new InvalidOperationException(
                    L("homeLoadFailed") + " " + e.WebErrorStatus));
            }

            core.NavigationStarting += Starting;
            core.NavigationCompleted += Completed;
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(25));
            try
            {
                // Navigate also reloads the same URL after a backend restart.
                core.Navigate(home);
                await loaded.Task.WaitAsync(timeout.Token);
                // Hidden WebViews can suspend requestAnimationFrame. Check the
                // committed React layout without waiting on a paint callback.
                const string ready = """
                    (() => {
                      const home = document.querySelector('[data-hub-home="ready"]');
                      return !!home && home.getBoundingClientRect().height > 0 &&
                        document.fonts.status === 'loaded';
                    })()
                    """;
                while (!_isClosing)
                {
                    if (await core.ExecuteScriptAsync(ready).WaitAsync(timeout.Token) == "true")
                        return;
                    await Task.Delay(50, timeout.Token);
                }
                throw new OperationCanceledException();
            }
            catch (OperationCanceledException) when (timeout.IsCancellationRequested)
            {
                throw new TimeoutException(L("homeLoadFailed"));
            }
            finally
            {
                core.NavigationStarting -= Starting;
                core.NavigationCompleted -= Completed;
            }
        }

        private readonly record struct TestResult(
            bool Ok,
            string Message);

        private bool IsHubPortAvailable(
            out string error)
        {
            error = "";
            TcpListener? listener = null;

            try
            {
                var address =
                    _settings.RunMode == "server"
                        ? IPAddress.Any
                        : IPAddress.Loopback;

                listener =
                    new TcpListener(
                        address,
                        HubPort);

                listener.Server.ExclusiveAddressUse = true;
                listener.Start();

                return true;
            }
            catch (SocketException)
            {
                error =
                    string.Format(
                        L("httpPortInUse"),
                        HubPort);

                return false;
            }
            finally
            {
                try
                {
                    listener?.Stop();
                }
                catch
                {
                }
            }
        }

        private static bool IsWebView2RuntimeAvailable()
        {
            try
            {
                var version =
                    CoreWebView2Environment
                        .GetAvailableBrowserVersionString();

                return !string.IsNullOrWhiteSpace(
                    version);
            }
            catch (WebView2RuntimeNotFoundException)
            {
                return false;
            }
        }

        private void PrepareWorkspace(bool migrateLegacyData)
        {
            var workspace =
                Path.GetFullPath(
                    _settings.WorkspaceDirectory);

            Directory.CreateDirectory(workspace);

            var dataRoot =
                Path.Combine(
                    workspace,
                    "data");

            Directory.CreateDirectory(
                Path.Combine(
                    dataRoot,
                    "config"));

            Directory.CreateDirectory(
                Path.Combine(
                    dataRoot,
                    "images"));

            Directory.CreateDirectory(
                Path.Combine(
                    dataRoot,
                    "state"));

            if (migrateLegacyData)
                TryMigrateLegacyData(dataRoot);

            var backendDir =
                Path.Combine(
                    AppContext.BaseDirectory,
                    "backend");

            var sourceWebRoot =
                Path.Combine(
                    backendDir,
                    "wwwroot");

            if (!Directory.Exists(sourceWebRoot))
            {
                throw new DirectoryNotFoundException(
                    L("backendWebUiNotFound") + $" {sourceWebRoot}");
            }

            // The workspace contains persistent user data only.
            // Built/static WebUI files stay with the application under backend/wwwroot.
            if (_settings.Protocol == "tcp")
                PersistTcpCommandCenterInstance(dataRoot);
        }

        private void TryMigrateLegacyData(string targetDataRoot)
        {
            try
            {
                var targetLayout =
                    Path.Combine(
                        targetDataRoot,
                        "config",
                        "layout.json");

                if (File.Exists(targetLayout))
                    return;

                var legacyData =
                    Path.Combine(
                        AppContext.BaseDirectory,
                        "backend",
                        "data");

                if (!Directory.Exists(legacyData))
                    return;

                if (!Directory.EnumerateFiles(
                        legacyData,
                        "*",
                        SearchOption.AllDirectories)
                    .Any())
                {
                    return;
                }

                CopyDirectoryMissingOnly(
                    legacyData,
                    targetDataRoot);

                AppendServerLog(
                    "INFO",
                    L("legacyDataMigrated") + $"{legacyData} -> {targetDataRoot}");
            }
            catch (Exception ex)
            {
                AppendServerLog(
                    "WARN",
                    L("legacyDataMigrationFailed") +
                    ex.Message);
            }
        }

        private void PersistTcpCommandCenterInstance(
            string dataRoot)
        {
            var path =
                Path.Combine(
                    dataRoot,
                    "config",
                    "command-center.json");

            bool powerIncludesProgramming =
                true;

            try
            {
                if (File.Exists(path))
                {
                    using var document =
                        JsonDocument.Parse(
                            File.ReadAllText(path));

                    if (document.RootElement.TryGetProperty(
                            "PowerIncludesProgramming",
                            out var value) &&
                        value.ValueKind is
                            JsonValueKind.True or
                            JsonValueKind.False)
                    {
                        powerIncludesProgramming =
                            value.GetBoolean();
                    }
                    else if (document.RootElement.TryGetProperty(
                                 "powerIncludesProgramming",
                                 out value) &&
                             value.ValueKind is
                                 JsonValueKind.True or
                                 JsonValueKind.False)
                    {
                        powerIncludesProgramming =
                            value.GetBoolean();
                    }
                }
            }
            catch
            {
            }

            var payload =
                new
                {
                    Host = _settings.TcpHost,
                    Port = _settings.TcpPort,
                    PowerIncludesProgramming =
                        powerIncludesProgramming
                };

            var temp =
                path + ".tmp";

            File.WriteAllText(
                temp,
                JsonSerializer.Serialize(
                    payload,
                    new JsonSerializerOptions
                    {
                        WriteIndented = true
                    }));

            File.Move(
                temp,
                path,
                true);
        }

        private static void CopyDirectoryMissingOnly(
            string source,
            string destination)
        {
            Directory.CreateDirectory(destination);

            foreach (var file in Directory.GetFiles(source))
            {
                var target =
                    Path.Combine(
                        destination,
                        Path.GetFileName(file));

                if (!File.Exists(target))
                    File.Copy(file, target);
            }

            foreach (var directory in Directory.GetDirectories(source))
            {
                CopyDirectoryMissingOnly(
                    directory,
                    Path.Combine(
                        destination,
                        Path.GetFileName(directory)));
            }
        }

        private void UpdateWindowTitle()
        {
            var version = GetHubVersion();

            if (_settings.RunMode != "server")
            {
                Title =
                    $"DCCExpressHub v{version} — local: 127.0.0.1:{HubPort}";
                return;
            }

            var lanIp =
                GetLanIpv4Address();

            Title =
                lanIp is null
                    ? $"DCCExpressHub v{version} — server: 0.0.0.0:{HubPort}"
                    : $"DCCExpressHub v{version} — server: {lanIp}:{HubPort}";
        }

        private static string GetHubVersion()
        {
            try
            {
                var dir = new DirectoryInfo(AppContext.BaseDirectory);
                while (dir is not null)
                {
                    var versionFile = Path.Combine(dir.FullName, "VERSION");
                    if (File.Exists(versionFile))
                    {
                        var value = File.ReadAllText(versionFile).Trim();
                        if (!string.IsNullOrWhiteSpace(value))
                            return value;
                    }
                    dir = dir.Parent;
                }
            }
            catch { }

            var informational = Assembly.GetExecutingAssembly()
                .GetCustomAttribute<AssemblyInformationalVersionAttribute>()?
                .InformationalVersion;

            if (!string.IsNullOrWhiteSpace(informational))
            {
                var plus = informational.IndexOf('+');
                return plus >= 0 ? informational[..plus] : informational;
            }

            return Assembly.GetExecutingAssembly().GetName().Version?.ToString() ?? "unknown";
        }

        private static string? GetLanIpv4Address()
        {
            try
            {
                foreach (var nic in NetworkInterface.GetAllNetworkInterfaces())
                {
                    if (nic.OperationalStatus != OperationalStatus.Up ||
                        nic.NetworkInterfaceType == NetworkInterfaceType.Loopback ||
                        nic.NetworkInterfaceType == NetworkInterfaceType.Tunnel)
                        continue;

                    var properties = nic.GetIPProperties();
                    if (!properties.GatewayAddresses.Any(g =>
                            g.Address.AddressFamily == AddressFamily.InterNetwork &&
                            !IPAddress.Any.Equals(g.Address)))
                        continue;

                    var address = properties.UnicastAddresses
                        .Select(x => x.Address)
                        .FirstOrDefault(x =>
                            x.AddressFamily == AddressFamily.InterNetwork &&
                            !IPAddress.IsLoopback(x) &&
                            !x.ToString().StartsWith("169.254.", StringComparison.Ordinal));

                    if (address is not null)
                        return address.ToString();
                }

                return Dns.GetHostEntry(Dns.GetHostName()).AddressList
                    .FirstOrDefault(x =>
                        x.AddressFamily == AddressFamily.InterNetwork &&
                        !IPAddress.IsLoopback(x) &&
                        !x.ToString().StartsWith("169.254.", StringComparison.Ordinal))
                    ?.ToString();
            }
            catch
            {
                return null;
            }
        }

        private string PidFilePath => Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "DCCExpressHub",
            PidFileName);

        private void KillStaleBackend()
        {
            if (!File.Exists(PidFilePath))
                return;

            try
            {
                var text = File.ReadAllText(PidFilePath).Trim();
                if (!int.TryParse(text, out var pid))
                    return;

                using var process = Process.GetProcessById(pid);
                if (!process.HasExited && IsOurBackend(process))
                {
                    process.Kill(entireProcessTree: true);
                    process.WaitForExit(5000);
                }
            }
            catch (ArgumentException)
            {
            }
            catch (InvalidOperationException)
            {
            }
            finally
            {
                TryDeletePidFile();
            }
        }

        private static bool IsOurBackend(Process process)
        {
            try
            {
                using var searcher = new System.Management.ManagementObjectSearcher(
                    $"SELECT CommandLine FROM Win32_Process WHERE ProcessId = {process.Id}");

                foreach (System.Management.ManagementObject obj in searcher.Get())
                {
                    var commandLine = obj["CommandLine"]?.ToString() ?? "";

                    return
                        commandLine.Contains(
                            "DCCExpressHub.Net.exe",
                            StringComparison.OrdinalIgnoreCase) ||
                        commandLine.Contains(
                            "DCCExpressHub.Net.dll",
                            StringComparison.OrdinalIgnoreCase);
                }
            }
            catch
            {
            }

            return false;
        }

        private async Task StartBackendAsync()
        {
            var backendDir = Path.Combine(AppContext.BaseDirectory, "backend");
            var workspace = Path.GetFullPath(_settings.WorkspaceDirectory);
            var webRoot = Path.Combine(backendDir, "wwwroot");
            var index = Path.Combine(webRoot, "index.html");
            if (!File.Exists(index))
                throw new FileNotFoundException(L("backendWebUiNotFound"), index);

            var env = new Dictionary<string, string?>(StringComparer.OrdinalIgnoreCase);
            env["DCCEXPRESS_DESKTOP_URL"] = HubListenUrl;
            env["ASPNETCORE_URLS"] = HubListenUrl;
            env["Urls"] = HubListenUrl;
            env["ASPNETCORE_ENVIRONMENT"] = "Production";
            env["ASPNETCORE_CONTENTROOT"] = workspace;
            env["ASPNETCORE_WEBROOT"] = webRoot;

            _backendShutdownToken = Guid.NewGuid().ToString("N");
            env["DCCEXPRESS_DESKTOP_SHUTDOWN_TOKEN"] = _backendShutdownToken;



            env["Layout__ModelScale"] = _settings.ModelScale;
            env["CommandCenter__Profile"] = StationProfile.Resolve(_settings.StationModel, _settings.Protocol);
            env["CommandCenter__Protocol"] =
                _settings.Protocol;

            env["DccEx__Transport"] =
                _settings.Protocol == "serial"
                    ? "Serial"
                    : "Tcp";

            env["DccEx__Host"] =
                _settings.TcpHost;

            env["DccEx__Port"] =
                _settings.TcpPort.ToString();

            env["DccEx__SerialPort"] =
                _settings.SerialPort;

            env["DccEx__BaudRate"] =
                _settings.SerialBaudRate.ToString();

            env["Z21__Host"] =
                _settings.TcpHost;

            env["Z21__Port"] =
                _settings.TcpPort.ToString();

            env["Z21__RBusOffset"] =
                (
                    _settings.Protocol == "z21"
                        ? _settings.RBusOffset
                        : _settings.Protocol is "yamorc7010" or "loconet" or "loconet-serial"
                            ? _settings.YaMoRcRBusOffset
                            : 0
                ).ToString();

            env["LocoNet__Host"] =
                _settings.TcpHost;

            env["LocoNet__SensorOffset"] =
                (
                    _settings.Protocol is "yamorc7010" or "loconet" or "loconet-serial"
                        ? _settings.YaMoRcLocoNetOffset
                        : 0
                ).ToString();

            env["LocoNet__LbServerFeedback"] =
                (_settings.Protocol == "yamorc7010" && _settings.UseLocoNet)
                    .ToString();

            env["LocoNet__LbServerPort"] =
                (_settings.Protocol == "loconet" ? _settings.TcpPort : 1234).ToString();

            env["LocoNet__SerialPort"] = _settings.SerialPort;
            env["LocoNet__SerialBaudRate"] = _settings.SerialBaudRate.ToString();
            env["LocoNet__SerialFeedback"] = (_settings.Protocol == "loconet-serial").ToString();

            env["LocoNet__BinaryFeedback"] =
                "false";

            env["LocoNet__BinaryPort"] =
                "5560";

            if (_settings.Protocol == "loconet-serial")
            {
                // Serial mode must not carry stale TCP/UDP endpoints into the
                // backend process, even as unused environment configuration.
                foreach (var key in new[]
                {
                    "DccEx__Host", "DccEx__Port",
                    "Z21__Host", "Z21__Port", "Z21__RBusOffset",
                    "LocoNet__Host", "LocoNet__LbServerPort",
                    "LocoNet__BinaryPort"
                })
                    env.Remove(key);
                env["LocoNet__LbServerFeedback"] = "false";
                env["LocoNet__BinaryFeedback"] = "false";
            }


            foreach (var entry in env)
                Environment.SetEnvironmentVariable(entry.Key, entry.Value);

            _backendExpectedStop = false;
            var runtime = new HubRuntime();
            _hub = runtime;
            try
            {
                await Task.Run(() => runtime.StartAsync(log: line => AppendServerLog("HUB", line)));
            }
            catch
            {
                _hub = null;
                await runtime.DisposeAsync();
                throw;
            }
        }
        private void Backend_Exited(
            object? sender,
            EventArgs e)
        {
            if (_isClosing ||
                _backendExpectedStop)
            {
                return;
            }

            int exitCode = -1;

            try
            {
                if (sender is Process process)
                    exitCode = process.ExitCode;
            }
            catch
            {
            }

            TryDeletePidFile();

            Dispatcher.BeginInvoke(() =>
            {
                if (_isClosing)
                    return;

                StartupText.Text =
                    string.Format(
                        L("backendCrashed"),
                        exitCode);

                if (RestartButton is { } restartButton)
                {
                    restartButton.Content = L("restartBackend");
                    restartButton.IsEnabled = true;
                    restartButton.Visibility = Visibility.Visible;
                }

                Browser.Visibility =
                    Visibility.Collapsed;

                StartupOverlay.Visibility =
                    Visibility.Visible;
            });
        }

        private async void RestartBackendButton_Click(
            object sender,
            RoutedEventArgs e)
        {
            if (_restartInProgress ||
                _isClosing)
            {
                return;
            }

            _restartInProgress = true;

            var restartButton = RestartButton;
            if (restartButton is not null)
                restartButton.IsEnabled = false;

            StartupText.Text = L("restartingBackend");

            try
            {
                await StopBackendAsync();

                if (!IsHubPortAvailable(
                        out var portError))
                {
                    throw new InvalidOperationException(
                        portError);
                }

                await StartBackendAsync();

                await WaitForBackendAsync(
                    TimeSpan.FromSeconds(20));

                StartupText.Text = L("loadingWebUi");
                await LoadHomeAsync();

                if (restartButton is not null)
                    restartButton.Visibility = Visibility.Collapsed;

                StartupOverlay.Visibility =
                    Visibility.Collapsed;

                Browser.Visibility =
                    Visibility.Visible;
            }
            catch (Exception ex)
            {
                Browser.Visibility =
                    Visibility.Collapsed;

                StartupText.Text =
                    L("backendRestartFailed") +
                    ex.Message;

                if (restartButton is not null)
                {
                    restartButton.Content = L("restartBackend");
                    restartButton.Visibility = Visibility.Visible;
                }
            }
            finally
            {
                if (restartButton is not null)
                    restartButton.IsEnabled = true;
                _restartInProgress = false;
            }
        }

        private async Task WaitForBackendAsync(TimeSpan timeout)
        {
            var until = DateTime.UtcNow + timeout;

            while (DateTime.UtcNow < until)
            {
                if (_hub is null || !_hub.IsRunning)
                    throw new InvalidOperationException(L("backendExited"));

                try
                {
                    using var response = await _http.GetAsync(HubUrl + "/");
                    if (response.IsSuccessStatusCode)
                        return;
                }
                catch { }

                await Task.Delay(200);
            }

            throw new TimeoutException(L("backendTimeout"));
        }

        private async void OnClosing(
            object? sender,
            System.ComponentModel.CancelEventArgs e)
        {
            if (_closeApproved)
            {
                FinalizeClose();
                return;
            }

            if (_closeDialogActive || _setupBusy || _restartInProgress)
            {
                e.Cancel = true;
                return;
            }

            // If no backend is running there is nothing that needs a power-off
            // decision. This also makes Cancel on the startup panel a clean exit.
            if (_hub is null ||
                !_hub.IsRunning)
            {
                _closeApproved = true;
                FinalizeClose();
                return;
            }

            e.Cancel = true;

            if (_closeDialogActive)
                return;

            _closeDialogActive = true;

            try
            {
                var choice =
                    await ShowCloseConfirmAsync();

                if (choice == CloseChoice.Cancel)
                    return;

                if (choice == CloseChoice.PowerOffAndExit)
                {
                    var powerOffOk =
                        await RequestTrackPowerOffAsync();

                    if (!powerOffOk)
                    {
                        var failedChoice =
                            await ShowPowerOffFailedConfirmAsync();

                        if (failedChoice != CloseChoice.ExitAnyway)
                            return;
                    }
                    else
                    {
                        await Task.Delay(300);
                    }
                }

                await ShowShutdownOverlayAsync();

                await StopBackendAsync();

                _closeApproved = true;
                Close();
            }
            finally
            {
                if (!_closeApproved)
                {
                    _isClosing = false;
                    _closeDialogActive = false;
                }
            }
        }

        private async Task ShowShutdownOverlayAsync()
        {
            _isClosing = true;

            Browser.Visibility =
                Visibility.Collapsed;

            SetupPanel.Visibility =
                Visibility.Collapsed;

            if (RestartButton is { } restartButton)
            {
                restartButton.Visibility =
                    Visibility.Collapsed;
            }

            StartupText.Text =
                L("shuttingDown");

            StartupOverlay.Visibility =
                Visibility.Visible;

            // Let WPF paint the shutdown state before backend termination can
            // spend several seconds waiting for a graceful process exit.
            await Dispatcher.InvokeAsync(
                () => { },
                DispatcherPriority.Render);
        }

        private Task<CloseChoice> ShowCloseConfirmAsync()
        {
            var dialog =
                new DesktopConfirmWindow(
                    this,
                    L("closeConfirmTitle"),
                    L("closeConfirmMessage"),
                    L("closePowerOffExit"),
                    L("closeCancel"),
                    L("closeExitWithoutPowerOff"));

            dialog.ShowDialog();

            var result =
                dialog.Result switch
                {
                    DesktopConfirmResult.Primary =>
                        CloseChoice.PowerOffAndExit,
                    DesktopConfirmResult.Secondary =>
                        CloseChoice.ExitWithoutPowerOff,
                    _ =>
                        CloseChoice.Cancel
                };

            return Task.FromResult(
                result);
        }

        private Task<CloseChoice> ShowPowerOffFailedConfirmAsync()
        {
            var dialog =
                new DesktopConfirmWindow(
                    this,
                    L("powerOffFailedTitle"),
                    L("powerOffFailedMessage"),
                    L("exitAnyway"),
                    L("closeCancel"));

            dialog.ShowDialog();

            return Task.FromResult(
                dialog.Result ==
                DesktopConfirmResult.Primary
                    ? CloseChoice.ExitAnyway
                    : CloseChoice.Cancel);
        }

        private void FinalizeClose()
        {
            _isClosing = true;

            // The asynchronous close pass has already stopped the runtime.

            try
            {
                _singleInstanceMutex?.ReleaseMutex();
            }
            catch
            {
            }

            _singleInstanceMutex?.Dispose();
            _singleInstanceMutex = null;

            _http.Dispose();
        }

        private async Task<bool> RequestTrackPowerOffAsync()
        {
            if (string.IsNullOrWhiteSpace(
                    _backendShutdownToken))
            {
                return false;
            }

            try
            {
                using var client =
                    new HttpClient
                    {
                        Timeout =
                            TimeSpan.FromSeconds(3)
                    };

                using var request =
                    new HttpRequestMessage(
                        HttpMethod.Post,
                        HubUrl + "/__desktop/power-off");

                request.Headers.TryAddWithoutValidation(
                    "X-DCCExpressHub-Shutdown-Token",
                    _backendShutdownToken);

                using var response =
                    await client.SendAsync(request);

                return response.IsSuccessStatusCode;
            }
            catch
            {
                return false;
            }
        }

        private void Window_PreviewKeyDown(object sender, System.Windows.Input.KeyEventArgs e)
        {
            if (e.Key == System.Windows.Input.Key.F10)
            {
                MainMenu.Visibility = MainMenu.Visibility == Visibility.Visible
                    ? Visibility.Collapsed
                    : Visibility.Visible;
                e.Handled = true;
                return;
            }

            if (e.Key == System.Windows.Input.Key.F11)
            {
                ToggleFullscreen();
                e.Handled = true;
                return;
            }

            if (e.Key == System.Windows.Input.Key.Escape && _isFullscreen)
            {
                ExitFullscreen();
                e.Handled = true;
            }
        }

        private void ToggleFullscreen()
        {
            if (_isFullscreen)
            {
                ExitFullscreen();
                return;
            }

            _previousWindowStyle = WindowStyle;
            _previousWindowState = WindowState;
            _previousResizeMode = ResizeMode;
            _previousBounds = new Rect(Left, Top, Width, Height);

            MainMenu.Visibility = Visibility.Collapsed;

            WindowStyle = WindowStyle.None;
            ResizeMode = ResizeMode.NoResize;
            WindowState = WindowState.Maximized;
            _isFullscreen = true;
        }

        private void ExitFullscreen()
        {
            if (!_isFullscreen) return;

            WindowState = WindowState.Normal;
            WindowStyle = _previousWindowStyle;
            ResizeMode = _previousResizeMode;

            Left = _previousBounds.Left;
            Top = _previousBounds.Top;
            Width = _previousBounds.Width;
            Height = _previousBounds.Height;

            if (_previousWindowState == WindowState.Maximized)
                WindowState = WindowState.Maximized;

            _isFullscreen = false;
        }

        private void AppendServerLog(string source, string line)
        {
            if (string.IsNullOrWhiteSpace(line)) return;
            Dispatcher.BeginInvoke(() =>
            {
                ServerLogText.AppendText($"[{DateTime.Now:HH:mm:ss.fff}] {source}: {line}{Environment.NewLine}");
                ServerLogText.ScrollToEnd();
            });
        }

        private void ServerLogMenuItem_Click(object sender, RoutedEventArgs e)
        {
            LogRow.Height = ServerLogMenuItem.IsChecked
                ? new GridLength(260)
                : new GridLength(0);
        }

        private void ClearLog_Click(object sender, RoutedEventArgs e)
        {
            ServerLogText.Clear();
        }

        private async Task StopBackendAsync()
        {
            _backendExpectedStop = true;
            var runtime = _hub;
            _hub = null;
            if (runtime is null) return;
            await Task.Run(async () => await runtime.DisposeAsync());
        }

        private async Task<bool> RequestGracefulBackendShutdownAsync()
        {
            if (string.IsNullOrWhiteSpace(
                    _backendShutdownToken))
            {
                return false;
            }

            using var client =
                new HttpClient
                {
                    Timeout =
                        TimeSpan.FromSeconds(2)
                };

            using var request =
                new HttpRequestMessage(
                    HttpMethod.Post,
                    HubUrl + "/__desktop/shutdown");

            request.Headers.TryAddWithoutValidation(
                "X-DCCExpressHub-Shutdown-Token",
                _backendShutdownToken);

            using var response =
                await client
                    .SendAsync(request)
                    .ConfigureAwait(false);

            return response.IsSuccessStatusCode;
        }

        private void TryDeletePidFile()
        {
            try
            {
                if (File.Exists(PidFilePath))
                    File.Delete(PidFilePath);
            }
            catch { }
        }
    }
}
