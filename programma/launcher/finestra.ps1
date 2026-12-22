# willowisp app: finestra tutta nostra (come BattGuide: senza bordi di Windows, sempre in primo piano)
# con dentro l'app (WebView2, il motore di Edge), comandata da un cristallo galleggiante.
# Clic sul cristallo = il cristallo si espande e sparisce, l'app esce da lui allargandosi.
# Nell'app il cristallo in alto a sinistra (o Esc) la rimette via e il cristallo ricompare lì; la X chiude tutto.
# La finestra si sposta trascinando l'intestazione e si ridimensiona dai bordi.
# Lo avvia tools\avvia.ps1, che sceglie la versione più recente dell'app (quella inclusa o una scaricata):
# così anche questo file si aggiorna da solo insieme al resto dell'app.
param([string]$Radice, [string]$CartellaApp, [int]$Larghezza = 460, [int]$Altezza = 840)
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, System.Windows.Forms, System.Drawing, System.Security
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

$radice = $Radice
$cartellaApp = $CartellaApp
$cartellaWV = Join-Path $radice 'tools\webview2'
$cartellaDati = Join-Path $env:LOCALAPPDATA 'ToolWisp'
New-Item -ItemType Directory -Force $cartellaDati | Out-Null
$registro = Join-Path $cartellaDati 'avvia.log'
$filePos = Join-Path $cartellaDati 'cristallo.txt'
$fileFinestra = Join-Path $cartellaDati 'finestra.txt'
$fileIco = Join-Path $cartellaApp 'img\icona-app.ico'
$url = 'https://willowisp.local/index.html?app=1'
function Scrivi-Registro($m) { try { Add-Content -Path $registro -Value ('{0:yyyy-MM-dd HH:mm:ss} {1}' -f (Get-Date), $m) } catch {} }
# l'app parte nascosta: se qualcosa va storto non deve restare invisibile senza dire niente
function Avvisa($testo) { [void][System.Windows.Forms.MessageBox]::Show("$testo`n`nDettagli nel file: $registro", 'willowisp app', 'OK', 'Warning') }
trap { Scrivi-Registro "errore all'avvio (riga $($_.InvocationInfo.ScriptLineNumber)): $_"; Avvisa "willowisp app non è riuscita ad aprirsi.`n`n$_"; break }
Scrivi-Registro "avvio $((Get-Content (Join-Path $cartellaApp 'versione.json') -Raw -ErrorAction SilentlyContinue) -replace '\s+', ' ') da $cartellaApp"

# il motore delle pagine (WebView2 Runtime, quello di Edge): si chiede direttamente a lui se c'è,
# così vale sia l'installazione per tutto il PC sia quella solo per l'utente
$versioneWV = $null
try {
  $env:PATH = "$cartellaWV;$env:PATH"
  Add-Type -Path (Join-Path $cartellaWV 'Microsoft.Web.WebView2.Core.dll')
  Add-Type -Path (Join-Path $cartellaWV 'Microsoft.Web.WebView2.WinForms.dll')
  $versioneWV = [Microsoft.Web.WebView2.Core.CoreWebView2Environment]::GetAvailableBrowserVersionString([NullString]::Value)
} catch { Scrivi-Registro "WebView2: $_" }
if (-not $versioneWV) {
  $r = [System.Windows.Forms.MessageBox]::Show("Per aprire willowisp app serve «Microsoft Edge WebView2 Runtime», che su questo PC non c'è.`n`nPremi OK per aprire la pagina di Microsoft da cui scaricarlo: installalo e riapri l'app.`nIntanto le guide si aprono nel browser.", 'willowisp app', 'OKCancel', 'Information')
  if ("$r" -eq 'OK') { Start-Process 'https://go.microsoft.com/fwlink/p/?LinkId=2124703' }
  Start-Process (Join-Path $cartellaApp 'index.html'); return
}
Scrivi-Registro "WebView2 $versioneWV"

Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Windows.Forms;
namespace Wisp {
  // finestra senza bordi ma ridimensionabile (cornice spessa con area non-client azzerata);
  // il clic sull'icona nella barra di Windows (riduci) la rimette nel cristallo
  public class Finestra : Form {
    public event EventHandler Riduci;
    protected override CreateParams CreateParams {
      get { CreateParams cp = base.CreateParams; cp.Style |= 0x00020000 | 0x00080000 | 0x00040000; return cp; }
    }
    protected override void WndProc(ref Message m) {
      if (m.Msg == 0x0083 && m.WParam != IntPtr.Zero) { m.Result = IntPtr.Zero; return; }
      if (m.Msg == 0x0112 && ((int)m.WParam & 0xFFF0) == 0xF020) { if (Riduci != null) Riduci(this, EventArgs.Empty); return; }
      base.WndProc(ref m);
    }
  }
  public static class Win {
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] public static extern bool ReleaseCapture();
    [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string t);
    [DllImport("dwmapi.dll")] public static extern int DwmSetWindowAttribute(IntPtr h, int a, ref int v, int s);
    // trascinare / ridimensionare: si fa credere a Windows che il clic sia sulla barra o sul bordo
    public static void Trascina(IntPtr h, int ht) { ReleaseCapture(); SendMessage(h, 0xA1, new IntPtr(ht), IntPtr.Zero); }
    // niente animazioni di Windows, nessun contorno e nessuna ombra di sistema: Windows 11 la disegnerebbe
    // attorno al rettangolo della finestra anche quando l'app è chiusa nel cristallo (l'«alone» scuro).
    // Gli angoli arrotondati li fa già la regione (Tonda).
    public static void Stile(IntPtr h) {
      int v = 1; DwmSetWindowAttribute(h, 3, ref v, 4);     // DWMWA_TRANSITIONS_FORCEDISABLED
      v = 1; DwmSetWindowAttribute(h, 2, ref v, 4);         // DWMWA_NCRENDERING_POLICY = DISABLED: niente ombra
      v = 1; DwmSetWindowAttribute(h, 33, ref v, 4);        // DWMWA_WINDOW_CORNER_PREFERENCE = DONOTROUND
      v = unchecked((int)0xFFFFFFFE); DwmSetWindowAttribute(h, 34, ref v, 4);   // DWMWA_BORDER_COLOR = nessuno
    }
    public static void InCima(IntPtr h) { SetWindowPos(h, new IntPtr(-1), 0, 0, 0, 0, 0x0013); }
    // sempre in primo piano, ma senza rimescolare l'ordine delle finestre a ogni secondo (come il launcher compilato):
    // si torna in cima solo se il «sempre in primo piano» si è perso o se una finestra visibile di un altro programma
    // le sta sopra e la copre. Le finestre dei programmi in «miei» (questo PowerShell, WebView2) non contano.
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out int v, int s);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint cmd);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [StructLayout(LayoutKind.Sequential)] struct RECT { public int L, T, R, B; }
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
    public static bool InCimaSeServe(IntPtr h, System.Collections.Generic.ICollection<uint> miei) {
      if ((GetWindowLong(h, -20) & 0x8) == 0 || Coperta(h, miei)) { InCima(h); return true; }
      return false;
    }
    static bool Coperta(IntPtr h, System.Collections.Generic.ICollection<uint> miei) {
      RECT r; if (!GetWindowRect(h, out r)) return false;
      for (IntPtr w = GetWindow(h, 3); w != IntPtr.Zero; w = GetWindow(w, 3)) {
        if (!IsWindowVisible(w)) continue;
        if ((GetWindowLong(w, -20) & 0x20) != 0) continue;   // WS_EX_TRANSPARENT: sovrapposizioni che lasciano passare i clic
        uint pid; GetWindowThreadProcessId(w, out pid);
        if (miei.Contains(pid)) continue;
        int nascosta; if (DwmGetWindowAttribute(w, 14, out nascosta, 4) == 0 && nascosta != 0) continue;   // DWMWA_CLOAKED
        RECT o; if (!GetWindowRect(w, out o)) continue;
        if (o.L < r.R && o.R > r.L && o.T < r.B && o.B > r.T && o.R > o.L && o.B > o.T) return true;
      }
      return false;
    }
    // un'identità tutta sua sulla barra di Windows: senza, l'app finisce nel gruppo di PowerShell e ne prende l'icona
    [DllImport("shell32.dll")] static extern int SetCurrentProcessExplicitAppUserModelID([MarshalAs(UnmanagedType.LPWStr)] string id);
    public static void IdApp(string id) { SetCurrentProcessExplicitAppUserModelID(id); }

    [DllImport("user32.dll")] static extern int SetWindowRgn(IntPtr h, IntPtr rgn, bool redraw);
    [DllImport("gdi32.dll")] static extern IntPtr CreateRectRgn(int l, int t, int r, int b);
    [DllImport("gdi32.dll")] static extern IntPtr CreateEllipticRgn(int l, int t, int r, int b);
    [DllImport("dwmapi.dll")] static extern int DwmFlush();
    public static void Nascondi(IntPtr h) { SetWindowRgn(h, CreateRectRgn(0, 0, 0, 0), true); }
    // angoli arrotondati della finestra (più morbidi di quelli di Windows)
    [DllImport("gdi32.dll")] static extern IntPtr CreateRoundRectRgn(int l, int t, int r, int b, int w, int h);
    public static int Raggio = 16;
    public static IntPtr Tonda(int w, int alt) { return CreateRoundRectRgn(0, 0, w + 1, alt + 1, Raggio * 2, Raggio * 2); }
    public static void Arrotonda(Form f) { SetWindowRgn(f.Handle, Tonda(f.Width, f.Height), true); }
    // richiesta POST su un thread a parte; la risposta torna sul thread della finestra (per l'accesso admin con GitHub)
    public static void Post(Control c, string url, string corpo, Action<string> fatto) {
      System.Threading.ThreadPool.QueueUserWorkItem(_ => {
        string r;
        try {
          using (var w = new System.Net.WebClient()) {
            w.Headers[System.Net.HttpRequestHeader.Accept] = "application/json";
            w.Headers[System.Net.HttpRequestHeader.ContentType] = "application/x-www-form-urlencoded";
            w.Headers[System.Net.HttpRequestHeader.UserAgent] = "willowisp-app";
            w.Encoding = System.Text.Encoding.UTF8;
            r = w.UploadString(url, corpo);
          }
        } catch (Exception e) { r = "{\"error\":\"rete\",\"error_description\":\"" + e.Message.Replace("\\", "/").Replace("\"", "'") + "\"}"; }
        try { c.BeginInvoke(fatto, r); } catch { }
      });
    }
    static int versione;    // l'app esce dal cristallo (o ci rientra): un cerchio che cresce/si stringe attorno al punto (cx, cy).
    // Gira su un thread a parte, un fotogramma per ogni aggiornamento dello schermo.
    public static void Rivela(Form f, int cx, int cy, bool apri, int ms, Action fine) {
      IntPtr h = f.Handle; int w = f.Width, alt = f.Height;
      int mia = System.Threading.Interlocked.Increment(ref versione);
      double dx = Math.Max(cx, w - cx), dy = Math.Max(cy, alt - cy), rmax = Math.Sqrt(dx * dx + dy * dy) + 2;
      var th = new System.Threading.Thread(() => {
        var sw = System.Diagnostics.Stopwatch.StartNew();
        while (true) {
          if (versione != mia) return;
          double t = Math.Min(1, sw.Elapsed.TotalMilliseconds / ms);
          double p = apri ? 1 - Math.Pow(1 - t, 4) : 1 - t * t * t;
          if (t >= 1) SetWindowRgn(h, apri ? Tonda(w, alt) : CreateRectRgn(0, 0, 0, 0), true);
          else { int r = (int)(14 + (rmax - 14) * p); SetWindowRgn(h, CreateEllipticRgn(cx - r, cy - r, cx + r, cy + r), true); }
          if (t >= 1) break;
          DwmFlush();
        }
        if (fine != null && versione == mia) f.BeginInvoke(fine);
      });
      th.IsBackground = true; th.Start();
    }
  }
}
'@
[void][Wisp.Win]::SetProcessDPIAware()
try { [Wisp.Win]::IdApp('willowisp.app') } catch { Scrivi-Registro "identità sulla barra: $_" }

# --- aggiornamenti dell'app: i file del programma stanno nella cartella programma/ del repository delle guide
Add-Type -ReferencedAssemblies System.Windows.Forms, System.Web.Extensions -TypeDefinition @'
using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Text;
using System.Windows.Forms;
using System.Web.Script.Serialization;
namespace Wisp {
  public static class Aggiorna {
    static WebClient Client() { var w = new WebClient(); w.Headers["User-Agent"] = "willowisp-app"; w.Headers["Accept"] = "application/vnd.github+json"; w.Encoding = Encoding.UTF8; return w; }
    static string Testo(string url) { using (var w = Client()) return w.DownloadString(url); }
    static byte[] Dati(string url) { using (var w = Client()) return w.DownloadData(url); }
    // impronta di un file come la calcola git: sha1("blob <dimensione>\0" + contenuto)
    public static string Impronta(byte[] b) {
      var testa = Encoding.ASCII.GetBytes("blob " + b.Length + "\0");
      using (var s = System.Security.Cryptography.SHA1.Create()) {
        s.TransformBlock(testa, 0, testa.Length, null, 0); s.TransformFinalBlock(b, 0, b.Length);
        return BitConverter.ToString(s.Hash).Replace("-", "").ToLowerInvariant();
      }
    }
    public static string Versione(string cartella) {
      try { var j = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(File.ReadAllText(Path.Combine(cartella, "versione.json"))); return Convert.ToString(j["versione"]); } catch { return "0"; }
    }
    public static int Confronta(string a, string b) {
      Version x, y; if (!Version.TryParse(a, out x)) x = new Version(0, 0); if (!Version.TryParse(b, out y)) y = new Version(0, 0); return x.CompareTo(y);
    }
    // elenco dei file della cartella dell'app con la loro impronta (per pubblicare una versione nuova)
    public static string Elenco(string cartella) {
      var sb = new StringBuilder("[");
      bool primo = true;
      foreach (var f in Directory.GetFiles(cartella, "*", SearchOption.AllDirectories)) {
        string rel = f.Substring(cartella.Length).TrimStart('\\').Replace('\\', '/');
        if (!primo) sb.Append(','); primo = false;
        sb.Append("{\"p\":").Append(new JavaScriptSerializer().Serialize(rel)).Append(",\"s\":\"").Append(Impronta(File.ReadAllBytes(f))).Append("\"}");
      }
      return sb.Append(']').ToString();
    }
    static void Copia(string da, string a) {
      foreach (var d in Directory.GetDirectories(da, "*", SearchOption.AllDirectories)) Directory.CreateDirectory(d.Replace(da, a));
      Directory.CreateDirectory(a);
      foreach (var f in Directory.GetFiles(da, "*", SearchOption.AllDirectories)) File.Copy(f, f.Replace(da, a), true);
    }
    // controlla GitHub su un thread a parte; risponde "" (niente di nuovo), la cartella pronta, oppure "errore: …"
    public static void Controlla(Control c, string repo, string ramo, string attuale, string versioni, Action<string> fatto) {
      System.Threading.ThreadPool.QueueUserWorkItem(_ => {
        string esito;
        try { esito = Prepara(repo, ramo, attuale, versioni); } catch (Exception e) { esito = "errore: " + e.Message; }
        try { c.BeginInvoke(fatto, esito); } catch { }
      });
    }
    static string Prepara(string repo, string ramo, string attuale, string versioni) {
      var js = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
      var commit = js.Deserialize<Dictionary<string, object>>(Testo("https://api.github.com/repos/" + repo + "/commits/" + ramo));
      string sha = (string)commit["sha"];
      string vRemota;
      try { vRemota = Convert.ToString(js.Deserialize<Dictionary<string, object>>(Testo("https://raw.githubusercontent.com/" + repo + "/" + sha + "/programma/versione.json"))["versione"]); }
      catch { return ""; }   // nessuna versione pubblicata
      if (Confronta(vRemota, Versione(attuale)) <= 0) return "";
      var albero = js.Deserialize<Dictionary<string, object>>(Testo("https://api.github.com/repos/" + repo + "/git/trees/" + sha + "?recursive=1"));
      var da = new List<string[]>();
      foreach (var o in (IEnumerable)albero["tree"]) {
        var e = (Dictionary<string, object>)o;
        string p = (string)e["path"];
        if ((string)e["type"] != "blob" || !p.StartsWith("programma/")) continue;
        string rel = p.Substring(10), locale = Path.Combine(attuale, rel.Replace('/', '\\'));
        if (File.Exists(locale) && Impronta(File.ReadAllBytes(locale)) == (string)e["sha"]) continue;
        da.Add(new[] { p, rel });
      }
      string nuova = Path.Combine(versioni, "app-" + vRemota);
      if (Directory.Exists(nuova)) Directory.Delete(nuova, true);
      Copia(attuale, nuova);
      foreach (var x in da) {
        var b = Dati("https://raw.githubusercontent.com/" + repo + "/" + sha + "/" + Uri.EscapeUriString(x[0]));
        string dst = Path.Combine(nuova, x[1].Replace('/', '\\'));
        Directory.CreateDirectory(Path.GetDirectoryName(dst));
        File.WriteAllBytes(dst, b);
      }
      if (Confronta(Versione(nuova), vRemota) != 0) throw new Exception("versione scaricata incompleta");
      return nuova;
    }
  }
}
'@

# collegamento sul desktop con l'icona del cristallo. Si crea al primo avvio e si rifà quando il pacchetto è nuovo
# o è stato spostato (il segno ricorda per quale cartella è stato fatto): un'icona rimasta da un pacchetto vecchio
# aprirebbe ancora quello. Se lo si cancella apposta, per la stessa cartella resta cancellato.
# L'immagine dell'icona sta in un posto fisso (ToolWisp\icona-app.ico): le cartelle scaricate negli aggiornamenti
# vengono cancellate col tempo e quella del pacchetto non si aggiorna. Se l'icona cambia, il collegamento si rifà una volta.
$iconaFissa = Join-Path $cartellaDati 'icona-app.ico'
try {
  if (-not (Test-Path $iconaFissa) -or (Get-FileHash $iconaFissa).Hash -ne (Get-FileHash $fileIco).Hash) { Copy-Item $fileIco $iconaFissa -Force }
} catch { Scrivi-Registro "icona: $_" }
$segnoCollegamento = Join-Path $cartellaDati 'collegamento.txt'
$fattoPer = if (Test-Path $segnoCollegamento) { "$(Get-Content $segnoCollegamento -Raw -Encoding UTF8)".Trim() } else { '' }
$segnoAttuale = "$radice|$((Get-FileHash $iconaFissa -ErrorAction SilentlyContinue).Hash)"
# dalla 1.4.0 il pacchetto si apre con willowisp app.exe (i pacchetti vecchi hanno solo il .vbs)
$avviatore = Join-Path $radice 'willowisp app.exe'
# l'exe ha l'icona dentro: Windows la mostra di sicuro (con l'.ico in ToolWisp a volte disegnava un foglio bianco)
$iconaLnk = "$avviatore,0"
if (Test-Path $avviatore) { $segnoAttuale += '|exe' } else { $avviatore = Join-Path $radice 'willowisp app.vbs'; $iconaLnk = "$iconaFissa,0" }
if ($fattoPer -ne $segnoAttuale) {
  try {
    $sh = New-Object -ComObject WScript.Shell
    $l = $sh.CreateShortcut((Join-Path ([Environment]::GetFolderPath('Desktop')) 'willowisp app.lnk'))
    $l.TargetPath = $avviatore; $l.WorkingDirectory = $radice; $l.IconLocation = $iconaLnk; $l.Description = 'Guide della gilda willØwisp'
    $l.Save()
    Scrivi-Registro "collegamento sul desktop per $radice"
  } catch { Scrivi-Registro "collegamento: $_" }
  Set-Content $segnoCollegamento $segnoAttuale -Encoding UTF8
}

$filePunta = Join-Path $cartellaDati 'app-attuale.txt'

# già aperta (magari chiusa nel cristallo, o col cristallo finito fuori schermo)? le si chiede di farsi vedere e basta
$mutex = New-Object Threading.Mutex($false, 'Local\willowisp-app')
if (-not $mutex.WaitOne(0)) {
  try { [void][Threading.EventWaitHandle]::OpenExisting('Local\willowisp-app-apri').Set() }
  catch { $gia = [Wisp.Win]::FindWindow([NullString]::Value, 'willowisp app'); if ($gia -ne [IntPtr]::Zero) { [void][Wisp.Win]::SetForegroundWindow($gia) } }
  return
}
$richiamo = New-Object Threading.EventWaitHandle($false, [Threading.EventResetMode]::AutoReset, 'Local\willowisp-app-apri')
# siamo l'unica app aperta: i processi di WebView2 rimasti da una sessione chiusa male (stessa cartella dei dati)
# impedirebbero al motore di partire, quindi si chiudono
try {
  if (Get-Process msedgewebview2 -ErrorAction SilentlyContinue) { Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe'" -ErrorAction Stop |
    Where-Object { $_.CommandLine -like "*$(Join-Path $cartellaDati 'webview2')*" } |
    ForEach-Object { Scrivi-Registro "chiudo un WebView2 rimasto aperto ($($_.ProcessId))"; Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue } }
} catch {}

$dpi = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds.Width / [Windows.SystemParameters]::PrimaryScreenWidth
[Wisp.Win]::Raggio = [int](16 * $dpi)
$scala = 1 / $dpi   # pixel fisici -> unità WPF
$area = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea

# --- la finestra dell'app
$form = New-Object Wisp.Finestra
$form.Text = 'willowisp app'
$form.FormBorderStyle = 'None'; $form.StartPosition = 'Manual'; $form.TopMost = $true; $form.ShowInTaskbar = $true
$form.BackColor = [Drawing.Color]::FromArgb(26, 16, 54)
if (Test-Path $fileIco) { $form.Icon = New-Object Drawing.Icon $fileIco }
$form.MinimumSize = New-Object Drawing.Size ([int](340 * $dpi)), ([int](420 * $dpi))
$form.Size = New-Object Drawing.Size ([int]($Larghezza * $dpi)), ([int]($Altezza * $dpi))
# logo = centro del cristallo in alto a sinistra nella pagina (pixel della pagina): la pagina lo comunica appena carica
$stato = @{ visibile = $false; pronta = $false; apri = $true; animando = $false; centro = $null; ht = 2; logo = @{ x = 34.0; y = 27.0; w = 30.0 } }
if (Test-Path $fileFinestra) {
  $p = (Get-Content $fileFinestra) -split ';'
  if ($p.Count -ge 4) { $form.Size = New-Object Drawing.Size ([int]$p[2]), ([int]$p[3]) }
}
$salvaFinestra = { "$($form.Left);$($form.Top);$($form.Width);$($form.Height)" | Set-Content $fileFinestra }
# chiusa nel cristallo la finestra va fuori da tutti gli schermi: anche invisibile, al suo posto Windows lascerebbe
# un'impronta scura sul desktop. Quando si riapre, $sistema la rimette dove sta il cristallo.
$via = {
  $vs = [System.Windows.Forms.SystemInformation]::VirtualScreen
  $form.Location = New-Object Drawing.Point ($vs.Left - $form.Width - 400), ($vs.Top - $form.Height - 400)
}
& $via

# --enable-smooth-scrolling: scorrimento morbido con la rotella anche quando in Windows gli «effetti di animazione» sono spenti
# (senza, Chromium salta a scatti di una riga)
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = '--disable-features=Translate,CalculateNativeWinOcclusion --disable-backgrounding-occluded-windows --disable-renderer-backgrounding --enable-smooth-scrolling'
$web = New-Object Microsoft.Web.WebView2.WinForms.WebView2
$web.Dock = 'Fill'
$web.DefaultBackgroundColor = $form.BackColor
$cp = New-Object Microsoft.Web.WebView2.WinForms.CoreWebView2CreationProperties
$cp.UserDataFolder = Join-Path $cartellaDati 'webview2'
$web.CreationProperties = $cp
$form.Controls.Add($web)

# --- il cristallo: finestra grande e trasparente, così il bagliore non viene tagliato
$LATO = 128
$icona = New-Object Windows.Window
$icona.WindowStyle = 'None'; $icona.AllowsTransparency = $true; $icona.Background = [Windows.Media.Brushes]::Transparent
$icona.Topmost = $true; $icona.ShowInTaskbar = $false; $icona.ResizeMode = 'NoResize'
$icona.Width = $LATO; $icona.Height = $LATO; $icona.Title = 'willowisp'
$img = New-Object Windows.Controls.Image
$bmpC = New-Object Windows.Media.Imaging.BitmapImage
$bmpC.BeginInit(); $bmpC.UriSource = [Uri](Join-Path $cartellaApp 'img\cristallo-icona.png'); $bmpC.CacheOption = 'OnLoad'; $bmpC.EndInit()
$img.Source = $bmpC; $img.Stretch = 'Uniform'; $img.Width = 58; $img.Height = 64
$img.HorizontalAlignment = 'Center'; $img.VerticalAlignment = 'Center'; $img.Cursor = [Windows.Input.Cursors]::Hand
$img.ToolTip = 'willowisp app · clic per aprire · trascina per spostare'
[Windows.Media.RenderOptions]::SetBitmapScalingMode($img, 'HighQuality')
$alone = New-Object Windows.Media.Effects.DropShadowEffect
$alone.Color = [Windows.Media.Color]::FromRgb(255, 50, 90); $alone.BlurRadius = 18; $alone.ShadowDepth = 0; $alone.Opacity = .65
$img.Effect = $alone
$zoom = New-Object Windows.Media.ScaleTransform 1, 1
$img.RenderTransformOrigin = [Windows.Point]::new(.5, .5); $img.RenderTransform = $zoom
$griglia = New-Object Windows.Controls.Grid; [void]$griglia.Children.Add($img)
$icona.Content = $griglia

# animazioni morbide del cristallo
function Anima($oggetto, $prop, $a, $ms, $facilita) {
  $an = New-Object Windows.Media.Animation.DoubleAnimation
  $an.To = $a; $an.Duration = [Windows.Duration]::new([TimeSpan]::FromMilliseconds($ms))
  if ($facilita) { $an.EasingFunction = $facilita }
  $oggetto.BeginAnimation($prop, $an)
}
$cubica = New-Object Windows.Media.Animation.CubicEase; $cubica.EasingMode = 'EaseOut'
$rimbalzo = New-Object Windows.Media.Animation.BackEase; $rimbalzo.EasingMode = 'EaseOut'; $rimbalzo.Amplitude = .45
$img.Add_MouseEnter({
  Anima $zoom ([Windows.Media.ScaleTransform]::ScaleXProperty) 1.1 260 $cubica; Anima $zoom ([Windows.Media.ScaleTransform]::ScaleYProperty) 1.1 260 $cubica
  Anima $alone ([Windows.Media.Effects.DropShadowEffect]::BlurRadiusProperty) 30 300 $cubica; Anima $alone ([Windows.Media.Effects.DropShadowEffect]::OpacityProperty) 1 300 $cubica
})
$img.Add_MouseLeave({
  Anima $zoom ([Windows.Media.ScaleTransform]::ScaleXProperty) 1 320 $cubica; Anima $zoom ([Windows.Media.ScaleTransform]::ScaleYProperty) 1 320 $cubica
  Anima $alone ([Windows.Media.Effects.DropShadowEffect]::BlurRadiusProperty) 18 320 $cubica; Anima $alone ([Windows.Media.Effects.DropShadowEffect]::OpacityProperty) .65 320 $cubica
})

$menu = New-Object Windows.Controls.ContextMenu
$vApri = New-Object Windows.Controls.MenuItem; $vApri.Header = 'Apri willowisp app'
$vAdmin = New-Object Windows.Controls.MenuItem; $vAdmin.Header = 'Accedi come admin…'
$vAgg = New-Object Windows.Controls.MenuItem; $vAgg.Header = 'Cerca aggiornamenti'
$vEsci = New-Object Windows.Controls.MenuItem; $vEsci.Header = 'Esci'
[void]$menu.Items.Add($vApri); [void]$menu.Items.Add($vAgg); [void]$menu.Items.Add($vAdmin); [void]$menu.Items.Add((New-Object Windows.Controls.Separator)); [void]$menu.Items.Add($vEsci)
$img.ContextMenu = $menu

# posizione del cristallo (ricordata): Left/Top della finestra trasparente
# il centro del cristallo deve cadere su uno schermo che c'è ancora (monitor staccato, risoluzione cambiata…),
# altrimenti il cristallo resterebbe irraggiungibile e l'app non si aprirebbe più
$suUnoSchermo = { param($l, $t)
  $c = New-Object Drawing.Point ([int](($l + $LATO / 2) / $scala)), ([int](($t + $LATO / 2) / $scala))
  [bool]([System.Windows.Forms.Screen]::AllScreens | Where-Object { $_.WorkingArea.Contains($c) })
}
$posIniziale = { $icona.Left = ($area.Right * $scala) - $LATO + 20; $icona.Top = 110 }
& $posIniziale
if (Test-Path $filePos) {
  try {
    $p = (Get-Content $filePos) -split ';'
    if ($p.Count -eq 2 -and (& $suUnoSchermo ([double]$p[0]) ([double]$p[1]))) { $icona.Left = [double]$p[0]; $icona.Top = [double]$p[1] }
    else { Scrivi-Registro "il cristallo era fuori dagli schermi: torna al suo posto" }
  } catch { Scrivi-Registro "posizione del cristallo: $_" }
}
$salvaPos = { "$($icona.Left);$($icona.Top)" | Set-Content $filePos }

# dove va l'app: il suo logo (il cristallo in alto a sinistra) cade esattamente dove sta il cristallo galleggiante
# (se lo schermo non basta, l'app rientra nei bordi e il cristallo la raggiunge)
$sistema = {
  # il logo segue il cristallo alla lettera, anche se una parte dell'app esce dallo schermo (poi la si trascina dove si vuole)
  $cx = ($icona.Left + $LATO / 2) / $scala; $cy = ($icona.Top + $LATO / 2) / $scala
  $x = $cx - $stato.logo.x * $dpi
  $y = $cy - $stato.logo.y * $dpi
  $form.Location = New-Object Drawing.Point ([int]$x), ([int]$y)
  # l'app si apre a partire dal cristallo
  $stato.centro = New-Object Drawing.PointF ([Math]::Max(0, [Math]::Min($form.Width, $cx - $form.Left))), ([Math]::Max(0, [Math]::Min($form.Height, $cy - $form.Top)))
}
# il cristallo si mette dove sta il logo dell'app (dopo che l'app è stata spostata)
$cristalloSulLogo = {
  $icona.Left = ($form.Left + $stato.logo.x * $dpi) * $scala - $LATO / 2
  $icona.Top = ($form.Top + $stato.logo.y * $dpi) * $scala - $LATO / 2
  # logo fuori dallo schermo (app trascinata oltre il bordo): il cristallo resta dentro, sul bordo più vicino
  if (-not (& $suUnoSchermo $icona.Left $icona.Top)) {
    $c = New-Object Drawing.Point ([int](($icona.Left + $LATO / 2) / $scala)), ([int](($icona.Top + $LATO / 2) / $scala))
    $wa = [System.Windows.Forms.Screen]::FromPoint($c).WorkingArea
    $mezzo = 32 / $scala
    $cx = [Math]::Max($wa.Left + $mezzo, [Math]::Min($wa.Right - $mezzo, $c.X)); $cy = [Math]::Max($wa.Top + $mezzo, [Math]::Min($wa.Bottom - $mezzo, $c.Y))
    $icona.Left = $cx * $scala - $LATO / 2; $icona.Top = $cy * $scala - $LATO / 2
  }
  & $salvaPos
}
$scalaLogo = { [Math]::Max(.3, [Math]::Min(1, $stato.logo.w / 58)) }
# l'app si apre/chiude con un cerchio che cresce dal cristallo (animazione in Wisp.Win.Rivela)
$finito = [Action] { try {
  $stato.animando = $false
  if ($stato.apri) { [void]$web.Focus() } else { & $via; & $compareCristallo; & $manda @{ t = 'visibile'; v = $false } }
} catch { Scrivi-Registro "fine animazione: $_" } }
$avvia = { param($apri, $ms)
  $stato.apri = $apri; $stato.animando = $true
  [Wisp.Win]::Rivela($form, [int]$stato.centro.X, [int]$stato.centro.Y, $apri, $ms, $finito)
}
# il cristallo si espande e svanisce, l'app esce da lui
$espandi = {
  if ($stato.visibile -or -not $stato.pronta) { return }
  $stato.visibile = $true
  & $manda @{ t = 'visibile'; v = $true }
  # riaperta dal cristallo: se l'ultimo controllo degli aggiornamenti è di più di 5 minuti fa, se ne fa uno subito
  if ($stato.ultimoControllo -and ((Get-Date) - $stato.ultimoControllo).TotalMinutes -ge 5 -and -not $nuovaCartella) {
    $controlloApp.Stop(); $controlloApp.Interval = [TimeSpan]::FromSeconds(2); $controlloApp.Start()
  }
  & $sistema
  # il cristallo si rimpicciolisce fino a diventare il logo dell'app, che intanto si apre attorno a lui
  $s = & $scalaLogo
  Anima $zoom ([Windows.Media.ScaleTransform]::ScaleXProperty) $s 260 $cubica; Anima $zoom ([Windows.Media.ScaleTransform]::ScaleYProperty) $s 260 $cubica
  Anima $img ([Windows.UIElement]::OpacityProperty) 0 300 $cubica
  [Wisp.Win]::InCima($form.Handle); [void][Wisp.Win]::SetForegroundWindow($form.Handle)
  & $avvia $true 340
  $t = New-Object Windows.Threading.DispatcherTimer; $t.Interval = [TimeSpan]::FromMilliseconds(240)
  $t.Add_Tick({ $this.Stop(); if ($stato.visibile) { $icona.Hide() } })
  $t.Start()
}
# il cristallo esce dal logo dell'app e torna alla sua misura con un piccolo rimbalzo
$compareCristallo = {
  $zoom.BeginAnimation([Windows.Media.ScaleTransform]::ScaleXProperty, $null); $zoom.BeginAnimation([Windows.Media.ScaleTransform]::ScaleYProperty, $null)
  $img.BeginAnimation([Windows.UIElement]::OpacityProperty, $null)
  $s = & $scalaLogo
  $zoom.ScaleX = $s; $zoom.ScaleY = $s; $img.Opacity = 1
  $icona.Show(); $icona.Topmost = $true; [void]$icona.Activate()
  Anima $zoom ([Windows.Media.ScaleTransform]::ScaleXProperty) 1 420 $rimbalzo; Anima $zoom ([Windows.Media.ScaleTransform]::ScaleYProperty) 1 420 $rimbalzo
}
# l'app si richiude nel suo logo; lì ricompare il cristallo
$riponi = {
  if (-not $stato.visibile) { return }
  $stato.visibile = $false
  & $cristalloSulLogo
  $stato.centro = New-Object Drawing.PointF ([float]($stato.logo.x * $dpi)), ([float]($stato.logo.y * $dpi))
  & $avvia $false 240
}
$esci = { if ($stato.visibile) { & $cristalloSulLogo }; & $salvaPos; & $salvaFinestra; $form.Close() }

# --- messaggi dalla pagina: trascina, bordi, torna nel cristallo
$web.Add_CoreWebView2InitializationCompleted({ param($s, $e)
  if (-not $e.IsSuccess) {
    Scrivi-Registro "WebView2 non parte: $($e.InitializationException)"
    Avvisa "Il motore dell'app (WebView2) non è partito, quindi le guide si aprono nel browser.`nChiudi willowisp app e riaprila; se succede ancora, riavvia il PC.`n`n$($e.InitializationException.Message)"
    Start-Process (Join-Path $cartellaApp 'index.html'); & $esci; return
  }
  $st = $web.CoreWebView2.Settings
  $st.AreDefaultContextMenusEnabled = $false; $st.IsStatusBarEnabled = $false; $st.IsZoomControlEnabled = $false
  $st.AreDevToolsEnabled = $false; $st.AreBrowserAcceleratorKeysEnabled = $false
  # la cartella app\ servita come sito locale (niente limiti di file://)
  $web.CoreWebView2.SetVirtualHostNameToFolderMapping('willowisp.local', $cartellaApp, [Microsoft.Web.WebView2.Core.CoreWebView2HostResourceAccessKind]::Allow)
  # i link esterni (pokepast.es, documenti, GitHub) si aprono nel browser normale
  # la pagina dell'app può usare gli appunti (codice di accesso, "Copia il testo") senza chiedere
  $web.CoreWebView2.add_PermissionRequested({ param($s, $e) if ($e.Uri -like 'https://willowisp.local/*' -and "$($e.PermissionKind)" -eq 'ClipboardRead') { $e.State = 'Allow' } })
  $web.CoreWebView2.add_NewWindowRequested({ param($s, $e) $e.Handled = $true; if ($e.Uri -match '^https?://') { Start-Process $e.Uri } })
  $web.CoreWebView2.Navigate($url)
})
$web.Add_WebMessageReceived({ param($s, $e)
  try {
    $m = $e.TryGetWebMessageAsString()
    if ($m -eq 'cristallo') { & $riponi }
    elseif ($m -like 'muovi:*') {
      $stato.ht = [int]$m.Substring(6)
      # dopo che il gestore è tornato: Windows prende il controllo del trascinamento
      [void]$form.BeginInvoke([Action] { [Wisp.Win]::Trascina($form.Handle, $stato.ht) })
    }
    elseif ($m.StartsWith('{')) {
      $j = $m | ConvertFrom-Json
      switch ($j.t) {
        'token?' { $t = & $leggiToken; if ($t) { & $manda @{ t = 'token'; token = $t } }; & $manda @{ t = 'versione'; cartella = $(if ($cartellaApp -eq (Join-Path $radice 'app')) { 'inclusa' } else { 'scaricata' }) } }
        'elenco-app' { $web.CoreWebView2.PostWebMessageAsString('{"t":"elenco-app","file":' + [Wisp.Aggiorna]::Elenco($cartellaApp) + '}') }
        'ricarica-ora' { & $passaAllaNuova }
        'logo' { $stato.logo = @{ x = [double]$j.x; y = [double]$j.y; w = [double]$j.w } }
        'esci' { & $esci }
        'errore-pagina' { Scrivi-Registro "pagina: $($j.msg)" }
        # trasparenza della finestra (dal cursore nell'intestazione): dal 30% al 100%
        'opacita' { $form.Opacity = [Math]::Max(0.3, [Math]::Min(1.0, [double]$j.v)) }
        'login' { & $avviaLogin }
        'logout' { Remove-Item $fileToken -ErrorAction SilentlyContinue }
        'apri' { if ($j.url -match '^https://') { Start-Process $j.url } }
      }
    }
  } catch { Scrivi-Registro "messaggio: $_" }
})

# --- accesso admin con GitHub (device flow): il token resta su questo PC, cifrato con l'account di Windows
$fileToken = Join-Path $cartellaDati 'admin.dat'
$manda = { param($o) try { $web.CoreWebView2.PostWebMessageAsString(($o | ConvertTo-Json -Compress)) } catch { Scrivi-Registro "manda: $_" } }
$salvaToken = { param($t) [IO.File]::WriteAllBytes($fileToken, [Security.Cryptography.ProtectedData]::Protect([Text.Encoding]::UTF8.GetBytes($t), $null, 'CurrentUser')) }
$leggiToken = { if (Test-Path $fileToken) { try { [Text.Encoding]::UTF8.GetString([Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($fileToken), $null, 'CurrentUser')) } catch { $null } } }
$login = @{ cid = ''; device = ''; intervallo = 5; scade = (Get-Date) }
$attesaLogin = New-Object Windows.Threading.DispatcherTimer
$avviaLogin = {
  $cfg = $null; try { $cfg = Get-Content (Join-Path $cartellaApp 'config.json') -Raw | ConvertFrom-Json } catch {}
  if (-not $cfg -or -not $cfg.clientId) { & $espandi; & $manda @{ t = 'login-errore'; msg = 'manca il clientId in app\config.json' }; return }
  $login.cid = $cfg.clientId
  [Wisp.Win]::Post($form, 'https://github.com/login/device/code', "client_id=$($login.cid)", [Action[string]] { param($r) & $codiceRicevuto $r })
}
$codiceRicevuto = { param($r)
  try {
    $j = $r | ConvertFrom-Json
    & $espandi
    if (-not $j.device_code) { & $manda @{ t = 'login-errore'; msg = "$($j.error_description) $($j.error)".Trim() }; return }
    $login.device = $j.device_code; $login.intervallo = [Math]::Max(5, [int]$j.interval); $login.scade = (Get-Date).AddSeconds([int]$j.expires_in)
    & $manda @{ t = 'login-codice'; codice = $j.user_code; url = $j.verification_uri }
    $attesaLogin.Interval = [TimeSpan]::FromSeconds($login.intervallo); $attesaLogin.Start()
  } catch { Scrivi-Registro "login: $_" }
}
$attesaLogin.Add_Tick({
  $attesaLogin.Stop()
  if ((Get-Date) -gt $login.scade) { & $manda @{ t = 'login-errore'; msg = 'il codice è scaduto, riprova' }; return }
  [Wisp.Win]::Post($form, 'https://github.com/login/oauth/access_token', "client_id=$($login.cid)&device_code=$($login.device)&grant_type=urn:ietf:params:oauth:grant-type:device_code", [Action[string]] { param($r) & $rispostaToken $r })
})
$rispostaToken = { param($r)
  try {
    $j = $r | ConvertFrom-Json
    if ($j.access_token) { & $salvaToken $j.access_token; & $manda @{ t = 'token'; token = $j.access_token }; return }
    if ($j.error -eq 'authorization_pending' -or $j.error -eq 'rete') { $attesaLogin.Start(); return }
    if ($j.error -eq 'slow_down') { $login.intervallo += 5; $attesaLogin.Interval = [TimeSpan]::FromSeconds($login.intervallo); $attesaLogin.Start(); return }
    & $manda @{ t = 'login-errore'; msg = "$($j.error_description) $($j.error)".Trim() }
  } catch { Scrivi-Registro "token: $_" }
}
$versioneLauncher = [Wisp.Aggiorna]::Versione($cartellaApp)
$web.Add_NavigationCompleted({
  # la pagina sa così che il launcher è di quelli che si aggiornano da soli (i pacchetti fino alla 1.1.0 non lo erano)
  & $manda @{ t = 'launcher'; versione = $versioneLauncher; opacita = $true }
  if (-not $stato.pronta) { $stato.pronta = $true; & $espandi; $controlloApp.Start() }
})

# --- aggiornamenti dell'app: poco dopo l'avvio e poi ogni 30 minuti
$nuovaCartella = $null
$controlloApp = New-Object Windows.Threading.DispatcherTimer
$controlloApp.Interval = [TimeSpan]::FromSeconds(8)
$controlloApp.Add_Tick({
  $controlloApp.Interval = [TimeSpan]::FromMinutes(30)
  if ($nuovaCartella) { return }
  $stato.ultimoControllo = Get-Date
  $cfg = $null; try { $cfg = Get-Content (Join-Path $cartellaApp 'config.json') -Raw | ConvertFrom-Json } catch {}
  if (-not $cfg -or -not $cfg.repo) { return }
  [Wisp.Aggiorna]::Controlla($form, $cfg.repo, $(if ($cfg.ramo) { $cfg.ramo } else { 'main' }), $cartellaApp, $cartellaDati, [Action[string]] { param($r) & $aggiornamentoPronto $r })
})
$aggiornamentoPronto = { param($r)
  if (-not $r) { if ($stato.chiesto) { Scrivi-Registro "controllo aggiornamenti: già all'ultima versione ($([Wisp.Aggiorna]::Versione($cartellaApp)))" }; $stato.chiesto = $false; return }
  $stato.chiesto = $false
  if ($r -like 'errore:*') { Scrivi-Registro "aggiornamento app: $r"; return }
  Scrivi-Registro "aggiornamento scaricato: versione $([Wisp.Aggiorna]::Versione($r)) in $r"
  $script:nuovaCartella = $r
  Set-Content $filePunta $r
  & $manda @{ t = 'app-aggiornata'; versione = [Wisp.Aggiorna]::Versione($r) }
}
# la pagina è libera (niente modifiche in corso): si passa subito alla versione nuova
$passaAllaNuova = {
  if (-not $nuovaCartella) { return }
  $script:cartellaApp = $nuovaCartella; $script:nuovaCartella = $null
  $web.CoreWebView2.ClearVirtualHostNameToFolderMapping('willowisp.local')
  $web.CoreWebView2.SetVirtualHostNameToFolderMapping('willowisp.local', $cartellaApp, [Microsoft.Web.WebView2.Core.CoreWebView2HostResourceAccessKind]::Allow)
  # la pagina si riapre da capo (indirizzo nuovo) invece di ricaricarla: niente resti della versione di prima
  $web.CoreWebView2.Navigate("$url&v=$([DateTime]::Now.Ticks)")
  # le versioni vecchie scaricate non servono più
  Get-ChildItem $cartellaDati -Directory -Filter 'app-*' | Where-Object { $_.FullName -ne $cartellaApp } | ForEach-Object { try { Remove-Item $_.FullName -Recurse -Force -ErrorAction Stop } catch {} }
}

# spostata o ridimensionata a mano: la si ricorda
$form.Add_ResizeEnd({ & $salvaFinestra; if ($stato.visibile) { & $cristalloSulLogo } })
# mentre la si ridimensiona gli angoli restano tondi
$form.Add_Resize({ if ($stato.visibile -and -not $stato.animando) { [Wisp.Win]::Arrotonda($form) } })
# clic sull'app nella barra di Windows: se è nel cristallo esce, se è fuori rientra
$form.Add_Activated({ if (-not $stato.visibile -and -not $stato.animando) { & $espandi } })
$form.Add_Riduci({ if ($stato.visibile) { & $riponi } else { & $espandi } })
$form.Add_FormClosed({ & $salvaPos; $icona.Close(); [System.Windows.Forms.Application]::ExitThread() })
# finché è nel cristallo la finestra ha una regione vuota: invisibile e "trasparente" ai clic, ma sempre viva (niente sfarfallii)
$form.Add_HandleCreated({ [Wisp.Win]::Stile($form.Handle); [Wisp.Win]::Nascondi($form.Handle) })

$img.Add_MouseLeftButtonDown({
  $da = [Windows.Point]::new($icona.Left, $icona.Top)
  try { $icona.DragMove() } catch {}
  $mosso = [Math]::Abs($icona.Left - $da.X) + [Math]::Abs($icona.Top - $da.Y)
  if ($mosso -lt 4) { & $espandi } else { & $salvaPos }
})
$vApri.Add_Click({ & $espandi })
# controllo subito, senza aspettare i 30 minuti (il risultato finisce nel registro e, se c'è, la versione nuova si carica)
$vAgg.Add_Click({ $stato.chiesto = $true; $controlloApp.Stop(); $controlloApp.Interval = [TimeSpan]::FromMilliseconds(200); $controlloApp.Start() })
$vAdmin.Add_Click({ & $avviaLogin })
$vEsci.Add_Click({ & $esci })

# sempre sopra a tutto (anche sopra i giochi a schermo intero in finestra), ma solo quando serve
$miei = New-Object 'System.Collections.Generic.HashSet[uint32]'; [void]$miei.Add([uint32]$PID)
$manoCristallo = New-Object Windows.Interop.WindowInteropHelper $icona
$timer = New-Object Windows.Threading.DispatcherTimer
$timer.Interval = [TimeSpan]::FromMilliseconds(1000)
$timer.Add_Tick({ try {
  if ($miei.Count -lt 2 -and $web.CoreWebView2) { [void]$miei.Add([uint32]$web.CoreWebView2.BrowserProcessId) }
  if ($stato.visibile) { [void][Wisp.Win]::InCimaSeServe($form.Handle, $miei) }
  if ($icona.IsVisible -and $manoCristallo.Handle -ne [IntPtr]::Zero) { [void][Wisp.Win]::InCimaSeServe($manoCristallo.Handle, $miei) }
  # qualcuno ha riaperto l'app (doppio clic sull'icona) mentre era già aperta: la si fa vedere
  if ($richiamo.WaitOne(0)) {
    if ($stato.visibile) { [Wisp.Win]::InCima($form.Handle); [void][Wisp.Win]::SetForegroundWindow($form.Handle) }
    else {
      if (-not (& $suUnoSchermo $icona.Left $icona.Top)) { & $posIniziale; & $salvaPos }
      & $espandi
    }
  }
} catch { Scrivi-Registro $_ } })

try {
  $icona.Show()
  [void]$web.EnsureCoreWebView2Async($null)
  $timer.Start()
  [System.Windows.Forms.Application]::Run($form)
} catch { Scrivi-Registro "avvio: $_"; Avvisa "willowisp app si è chiusa per un errore.`n`n$_" }
$mutex.ReleaseMutex()
