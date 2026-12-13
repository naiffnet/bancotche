// Banco Tchê.exe: o programa do Windows que liga o servidor do jogo e mostra endereço, PIN e QR Code.
// O computador continua sendo o servidor; celulares e TV entram pelo navegador, como sempre.
// Compilado com o csc do .NET Framework 4 que vem no Windows (C# 5) por windows\gerar-exe.ps1.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("Banco Tchê")]
[assembly: AssemblyProduct("Banco Tchê")]
[assembly: AssemblyDescription("Banco imobiliário gaúcho na rede local")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.0")]

namespace BancoTche
{
    static class Programa
    {
        const string NOME_MUTEX = "BancoTche-Lancador-Unico";
        const string NOME_EVENTO = "BancoTche-Lancador-Mostrar";

        [STAThread]
        static void Main()
        {
            bool primeiro;
            using (var mutex = new Mutex(true, NOME_MUTEX, out primeiro))
            {
                if (!primeiro)
                {
                    // Já está aberto: pede para a janela que está rodando aparecer
                    try { EventWaitHandle.OpenExisting(NOME_EVENTO).Set(); } catch { }
                    return;
                }
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                var evento = new EventWaitHandle(false, EventResetMode.AutoReset, NOME_EVENTO);
                var janela = new JanelaPrincipal();
                string[] args = Environment.GetCommandLineArgs();
                if (args.Length >= 3 && args[1] == "--captura") janela.CapturaAoIniciar = args[2];
                var vigia = new Thread(delegate ()
                {
                    while (true)
                    {
                        evento.WaitOne();
                        try { janela.BeginInvoke(new Action(janela.Mostrar)); } catch { }
                    }
                });
                vigia.IsBackground = true;
                vigia.Start();
                Application.Run(janela);
                GC.KeepAlive(mutex);
            }
        }
    }

    /// Garante que o node.exe morre junto com este programa, mesmo se ele for fechado à força.
    static class TrabalhoWindows
    {
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
        static extern IntPtr CreateJobObject(IntPtr a, string nome);
        [DllImport("kernel32.dll")]
        static extern bool SetInformationJobObject(IntPtr job, int tipo, IntPtr info, uint tamanho);
        [DllImport("kernel32.dll", SetLastError = true)]
        static extern bool AssignProcessToJobObject(IntPtr job, IntPtr processo);

        [StructLayout(LayoutKind.Sequential)]
        struct BASIC_LIMIT
        {
            public long PerProcessUserTimeLimit, PerJobUserTimeLimit;
            public uint LimitFlags;
            public UIntPtr MinimumWorkingSetSize, MaximumWorkingSetSize;
            public uint ActiveProcessLimit;
            public UIntPtr Affinity;
            public uint PriorityClass, SchedulingClass;
        }
        [StructLayout(LayoutKind.Sequential)]
        struct IO_COUNTERS { public ulong a, b, c, d, e, f; }
        [StructLayout(LayoutKind.Sequential)]
        struct EXTENDED_LIMIT
        {
            public BASIC_LIMIT Basic;
            public IO_COUNTERS Io;
            public UIntPtr ProcessMemoryLimit, JobMemoryLimit, PeakProcessMemoryUsed, PeakJobMemoryUsed;
        }

        static IntPtr job = IntPtr.Zero;

        public static void Vincular(Process p)
        {
            try
            {
                if (job == IntPtr.Zero)
                {
                    job = CreateJobObject(IntPtr.Zero, null);
                    var info = new EXTENDED_LIMIT();
                    info.Basic.LimitFlags = 0x2000; // KILL_ON_JOB_CLOSE
                    int tam = Marshal.SizeOf(typeof(EXTENDED_LIMIT));
                    IntPtr ptr = Marshal.AllocHGlobal(tam);
                    Marshal.StructureToPtr(info, ptr, false);
                    SetInformationJobObject(job, 9, ptr, (uint)tam);
                    Marshal.FreeHGlobal(ptr);
                }
                AssignProcessToJobObject(job, p.Handle);
            }
            catch { /* sem o vínculo, o Encerrar ainda derruba o servidor */ }
        }
    }

    class JanelaPrincipal : Form
    {
        static readonly Color VERDE = Color.FromArgb(0, 122, 61);
        static readonly Color VERMELHO = Color.FromArgb(200, 16, 46);
        static readonly Color AMARELO = Color.FromArgb(255, 205, 0);

        readonly string pastaBase = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "BancoTche");
        string pastaApp, pastaDados;

        Process servidor;
        bool encerrando;
        string urlLocal = "", urlLan = "", urlNome = "";

        Label lblStatus, lblEndereco, lblIp, lblPin;
        PictureBox picQr;
        Button btnBanco, btnTv, btnJogador, btnReiniciar;
        TextBox txtLog;

        public JanelaPrincipal()
        {
            pastaDados = Path.Combine(pastaBase, "dados");
            Text = "Banco Tchê — servidor da rede local";
            Font = new Font("Segoe UI", 10f);
            BackColor = Color.White;
            ClientSize = new Size(780, 680);
            FormBorderStyle = FormBorderStyle.FixedSingle;
            MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
            AutoScaleMode = AutoScaleMode.None;
            MontarTela();
            // Telas com zoom (125%, 150%…): o manifesto pede nitidez, aqui a janela cresce junto
            float fator = 1f;
            using (var g = CreateGraphics()) fator = g.DpiX / 96f;
            if (fator > 1.01f) Scale(new SizeF(fator, fator));
        }

        /// Uso interno (gerar-exe.ps1 -Testar): salva uma imagem da janela quando o jogo entra no ar e fecha.
        public string CapturaAoIniciar;

        /* ---------------- Tela ---------------- */
        void MontarTela()
        {
            var topo = new Panel { Dock = DockStyle.Top, Height = 64, BackColor = VERDE };
            var faixa = new Panel { Dock = DockStyle.Top, Height = 6, BackColor = AMARELO };
            var faixa2 = new Panel { Dock = DockStyle.Top, Height = 6, BackColor = VERMELHO };
            var titulo = new Label
            {
                Text = "Banco Tchê",
                ForeColor = Color.White,
                Font = new Font("Segoe UI Semibold", 20f),
                AutoSize = true,
                Location = new Point(18, 12)
            };
            topo.Controls.Add(titulo);

            var corpo = new Panel { Dock = DockStyle.Fill, Padding = new Padding(18, 14, 18, 12) };

            lblStatus = new Label { Text = "Preparando…", AutoSize = true, Location = new Point(18, 14), ForeColor = Color.DimGray };

            var lblTitEnd = new Label { Text = "Endereço do jogo (no celular, na TV e aqui):", AutoSize = true, Location = new Point(18, 44) };
            lblEndereco = new Label
            {
                Text = "—",
                AutoSize = true,
                Location = new Point(16, 66),
                Font = new Font("Segoe UI Semibold", 20f),
                ForeColor = VERDE,
                Cursor = Cursors.Hand
            };
            lblEndereco.Click += delegate { Abrir(""); };
            lblIp = new Label { Text = "", AutoSize = true, Location = new Point(18, 106), ForeColor = Color.DimGray };

            var lblTitPin = new Label { Text = "PIN do banqueiro:", AutoSize = true, Location = new Point(18, 140) };
            lblPin = new Label
            {
                Text = "—",
                AutoSize = true,
                Location = new Point(16, 160),
                Font = new Font("Consolas", 26f, FontStyle.Bold),
                ForeColor = VERMELHO
            };

            btnBanco = Botao("🏦  Abrir painel do banqueiro", 18, 222, delegate { Abrir("/banco"); });
            btnTv = Botao("📺  Abrir tela da TV", 18, 266, delegate { Abrir("/tv"); });
            btnJogador = Botao("📱  Abrir como jogador", 18, 310, delegate { Abrir("/jogador"); });
            btnReiniciar = Botao("🔄  Reiniciar servidor", 18, 354, delegate { Reiniciar(); });
            var btnDados = Botao("📁  Pasta das partidas salvas", 18, 398, delegate
            {
                Directory.CreateDirectory(pastaDados);
                Process.Start("explorer.exe", "\"" + pastaDados + "\"");
            });

            picQr = new PictureBox
            {
                Size = new Size(250, 250),
                Location = new Point(470, 40),
                SizeMode = PictureBoxSizeMode.Zoom,
                BorderStyle = BorderStyle.FixedSingle
            };
            var lblQr = new Label
            {
                Text = "Aponte a câmera do celular\npara entrar no jogo",
                TextAlign = ContentAlignment.MiddleCenter,
                Size = new Size(250, 44),
                Location = new Point(470, 294),
                ForeColor = Color.DimGray
            };
            var lblDica = new Label
            {
                Text = "Todos no mesmo Wi-Fi. Se o Windows perguntar, libere o acesso em redes privadas.\n\nFechar esta janela encerra o jogo. A partida fica salva e continua de onde parou ao abrir de novo.",
                Size = new Size(290, 130),
                Location = new Point(466, 350),
                ForeColor = Color.DimGray,
                Font = new Font("Segoe UI", 9f)
            };

            txtLog = new TextBox
            {
                Multiline = true,
                ReadOnly = true,
                ScrollBars = ScrollBars.Vertical,
                Dock = DockStyle.Bottom,
                Height = 90,
                Font = new Font("Consolas", 8.5f),
                BackColor = Color.FromArgb(245, 245, 245)
            };
            var lblLog = new Label { Text = "Mensagens do servidor", Dock = DockStyle.Bottom, Height = 20, ForeColor = Color.DimGray, Font = new Font("Segoe UI", 8.5f) };

            corpo.Controls.AddRange(new Control[] { lblStatus, lblTitEnd, lblEndereco, lblIp, lblTitPin, lblPin, btnBanco, btnTv, btnJogador, btnReiniciar, btnDados, picQr, lblQr, lblDica });
            Controls.Add(corpo);
            Controls.Add(lblLog);
            Controls.Add(txtLog);
            Controls.Add(faixa2);
            Controls.Add(faixa);
            Controls.Add(topo);
            AtivarBotoes(false);
        }

        Button Botao(string texto, int x, int y, EventHandler acao)
        {
            var b = new Button
            {
                Text = texto,
                Location = new Point(x, y),
                Size = new Size(300, 38),
                TextAlign = ContentAlignment.MiddleLeft,
                FlatStyle = FlatStyle.System
            };
            b.Click += acao;
            return b;
        }

        void AtivarBotoes(bool ativo)
        {
            btnBanco.Enabled = btnTv.Enabled = btnJogador.Enabled = ativo;
        }

        public void Mostrar()
        {
            Show();
            if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
            Activate();
        }

        void Abrir(string caminho)
        {
            if (urlLocal == "") return;
            try { Process.Start(urlLocal + caminho); }
            catch (Exception e) { MessageBox.Show("Não consegui abrir o navegador: " + e.Message, "Banco Tchê"); }
        }

        /* ---------------- Ciclo de vida ---------------- */
        protected override void OnShown(EventArgs e)
        {
            base.OnShown(e);
            var t = new Thread(delegate ()
            {
                string erro = null;
                try { PrepararArquivos(); }
                catch (Exception ex) { erro = ex.Message; }
                if (IsDisposed || encerrando) return;
                try { BeginInvoke(new Action(delegate
                {
                    if (encerrando) return;
                    if (erro != null)
                    {
                        Status("Não consegui preparar os arquivos do jogo: " + erro, true);
                        return;
                    }
                    IniciarServidor();
                })); } catch { /* janela já fechada */ }
            });
            t.IsBackground = true;
            t.Start();
        }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            // Fechar a janela encerra o jogo: o servidor para junto (a partida já está salva em disco)
            encerrando = true;
            PararServidor();
            base.OnFormClosing(e);
        }

        void Encerrar()
        {
            encerrando = true;
            Close();
        }

        /* ---------------- Arquivos do jogo (Node + servidor) ---------------- */
        void PrepararArquivos()
        {
            var asm = Assembly.GetExecutingAssembly();
            string versao;
            using (var s = asm.GetManifestResourceStream("versao.txt"))
            using (var r = new StreamReader(s)) versao = r.ReadToEnd().Trim();

            pastaApp = Path.Combine(pastaBase, "app", versao);
            if (File.Exists(Path.Combine(pastaApp, "pronto.txt"))) return;

            Invoke(new Action(delegate { Status("Preparando o jogo pela primeira vez neste computador…", false); }));
            string temp = pastaApp + ".tmp";
            if (Directory.Exists(temp)) Directory.Delete(temp, true);
            Directory.CreateDirectory(temp);
            using (var s = asm.GetManifestResourceStream("payload.zip"))
            using (var zip = new ZipArchive(s, ZipArchiveMode.Read))
            {
                foreach (var item in zip.Entries)
                {
                    string destino = Path.GetFullPath(Path.Combine(temp, item.FullName));
                    if (!destino.StartsWith(Path.GetFullPath(temp), StringComparison.OrdinalIgnoreCase)) continue;
                    if (item.FullName.EndsWith("/")) { Directory.CreateDirectory(destino); continue; }
                    Directory.CreateDirectory(Path.GetDirectoryName(destino));
                    item.ExtractToFile(destino, true);
                }
            }
            File.WriteAllText(Path.Combine(temp, "pronto.txt"), versao);
            if (Directory.Exists(pastaApp)) Directory.Delete(pastaApp, true);
            Directory.Move(temp, pastaApp);

            // Versões antigas do jogo (as partidas salvas ficam em "dados" e não são tocadas)
            foreach (var d in Directory.GetDirectories(Path.Combine(pastaBase, "app")))
            {
                if (!string.Equals(Path.GetFullPath(d), Path.GetFullPath(pastaApp), StringComparison.OrdinalIgnoreCase))
                    try { Directory.Delete(d, true); } catch { }
            }
        }

        /* ---------------- Servidor ---------------- */
        void IniciarServidor()
        {
            Directory.CreateDirectory(pastaDados);
            var psi = new ProcessStartInfo
            {
                FileName = Path.Combine(pastaApp, "node.exe"),
                Arguments = "server.js",
                WorkingDirectory = pastaApp,
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                StandardOutputEncoding = new UTF8Encoding(false),
                StandardErrorEncoding = new UTF8Encoding(false)
            };
            psi.EnvironmentVariables["LANCADOR"] = "1";
            psi.EnvironmentVariables["DADOS_DIR"] = pastaDados;

            Status("Ligando o servidor…", false);
            urlLocal = "";
            AtivarBotoes(false);
            var p = new Process { StartInfo = psi, EnableRaisingEvents = true };
            p.OutputDataReceived += delegate (object s, DataReceivedEventArgs a) { if (a.Data != null) Linha(a.Data); };
            p.ErrorDataReceived += delegate (object s, DataReceivedEventArgs a) { if (a.Data != null) Linha(a.Data); };
            p.Exited += delegate
            {
                int codigo = -1;
                try { codigo = p.ExitCode; } catch { }
                try
                {
                    BeginInvoke(new Action(delegate
                    {
                        if (servidor != p || encerrando) return;
                        servidor = null;
                        urlLocal = "";
                        AtivarBotoes(false);
                        Status("O servidor parou (código " + codigo + "). Veja as mensagens abaixo e clique em Reiniciar.", true);
                        Mostrar();
                    }));
                }
                catch { }
            };
            try
            {
                p.Start();
            }
            catch (Exception e)
            {
                Status("Não consegui ligar o servidor: " + e.Message, true);
                return;
            }
            servidor = p;
            TrabalhoWindows.Vincular(p);
            p.BeginOutputReadLine();
            p.BeginErrorReadLine();
        }

        void PararServidor()
        {
            var p = servidor;
            servidor = null;
            if (p == null) return;
            try { if (!p.HasExited) { p.Kill(); p.WaitForExit(3000); } } catch { }
        }

        void Reiniciar()
        {
            PararServidor();
            txtLog.Clear();
            picQr.Image = null;
            IniciarServidor();
        }

        void Linha(string texto)
        {
            try { BeginInvoke(new Action(delegate { TratarLinha(texto); })); } catch { }
        }

        static string Campo(string json, string nome)
        {
            var m = Regex.Match(json, "\"" + nome + "\":\"([^\"]*)\"");
            return m.Success ? m.Groups[1].Value : "";
        }

        void TratarLinha(string texto)
        {
            if (texto.StartsWith("@@LANCADOR "))
            {
                string json = texto.Substring(11);
                urlLocal = Campo(json, "local");
                urlLan = Campo(json, "url");
                urlNome = Campo(json, "urlNome");
                lblEndereco.Text = urlNome != "" ? urlNome : urlLan;
                lblIp.Text = urlNome != "" ? "ou pelo IP: " + urlLan + "  (aparelhos antigos)" : "";
                lblPin.Text = Campo(json, "pin");
                Status("✅ Jogo no ar. Só aparelhos da rede local conseguem entrar.", false);
                AtivarBotoes(true);
                CarregarQr();
                if (CapturaAoIniciar != null)
                {
                    var timer = new System.Windows.Forms.Timer { Interval = 2500 };
                    timer.Tick += delegate
                    {
                        timer.Stop();
                        using (var bmp = new Bitmap(Width, Height))
                        {
                            DrawToBitmap(bmp, new Rectangle(0, 0, Width, Height));
                            bmp.Save(CapturaAoIniciar, System.Drawing.Imaging.ImageFormat.Png);
                        }
                        Encerrar();
                    };
                    timer.Start();
                }
                return;
            }
            if (txtLog.TextLength > 60000) txtLog.Text = txtLog.Text.Substring(30000);
            txtLog.AppendText(texto + Environment.NewLine);
        }

        void CarregarQr()
        {
            string url = urlLocal + "/api/qr.png";
            var t = new Thread(delegate ()
            {
                try
                {
                    byte[] dados;
                    using (var wc = new WebClient()) dados = wc.DownloadData(url);
                    var img = Image.FromStream(new MemoryStream(dados));
                    BeginInvoke(new Action(delegate { picQr.Image = img; }));
                }
                catch { /* sem QR: o endereço continua na tela */ }
            });
            t.IsBackground = true;
            t.Start();
        }

        void Status(string texto, bool erro)
        {
            lblStatus.Text = texto;
            lblStatus.ForeColor = erro ? VERMELHO : Color.DimGray;
        }
    }
}
