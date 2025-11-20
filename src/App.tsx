import { useEffect, useState } from "react";
import { JsonRpcProvider, formatEther, ethers } from "ethers";
import { COUNTER_ADDRESS, COUNTER_ABI } from "./contracts/counter";

const provider = new JsonRpcProvider(import.meta.env.VITE_SEPOLIA_RPC_URL);

function App() {
  // ==== 余额查询相关状态 ====
  const [address, setAddress] = useState("");
  const [balance, setBalance] = useState<string | null>(null);
  const [blockNumber, setBlockNumber] = useState<number | null>(null);
  const [loadingBalance, setLoadingBalance] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // ==== 交易查询相关状态 ====
  const [txHash, setTxHash] = useState("");
  const [txLoading, setTxLoading] = useState(false);
  const [txError, setTxError] = useState<string | null>(null);
  const [txInfo, setTxInfo] = useState<{
    from: string;
    to: string | null;
    valueEth: string;
    blockNumber: number | null;
    confirmations: number;
  } | null>(null);

  // 页面加载时，先读一次最新区块号
  useEffect(() => {
    (async () => {
      try {
        const bn = await provider.getBlockNumber();
        setBlockNumber(bn);
      } catch (err) {
        console.error(err);
      }
    })();
  }, []);

  // 读取余额
  const handleReadBalance = async () => {
    if (!address) {
      setError("请先输入一个地址");
      return;
    }

    try {
      setError(null);
      setLoadingBalance(true);

      const balanceWei = await provider.getBalance(address);
      const balanceEth = formatEther(balanceWei);
      setBalance(balanceEth);

      const bn = await provider.getBlockNumber();
      setBlockNumber(bn);
    } catch (err: any) {
      console.error(err);
      setError(err.message ?? "读取失败，请检查地址或网络");
      setBalance(null);
    } finally {
      setLoadingBalance(false);
    }
  };

  // 使用 MetaMask 当前账户
  const handleUseMetamaskAddress = async () => {
    if (!window.ethereum) {
      setError("没有检测到 MetaMask， 请先安装或开启扩展");
      return;
    }

    try {
      setError(null);
      const accounts: string[] = await window.ethereum.request({
        method: "eth_requestAccounts",
      });
      if (accounts.length === 0) {
        setError("MetaMask 没有可用账户");
        return;
      }
      setAddress(accounts[0]);
    } catch (err: any) {
      console.error(err);
      setError(err.message ?? "获取 MetaMask 账户失败");
    }
  };

  // ==== 新增：按 txHash 读取交易 ====
  const handleReadTransaction = async () => {
    setTxInfo(null);
    setTxError("");
    const hash = txHash.trim();
    // 1️⃣ 基础校验：是否为空
    if (!hash) {
      setTxError("请先输入交易哈希（tx hash）");
      return;
    }

    // 2️⃣ 格式校验：0x + 64 位十六进制字符
    const txHashRegex = /^0x[0-9a-fA-F]{64}$/;
    if (!txHashRegex.test(hash)) {
      setTxError(
        "交易哈希格式不正确：应为 0x 开头 + 64 个十六进制字符。\n" +
          "建议直接从 sepolia.etherscan.io 复制完整的 Transaction Hash。"
      );
      return;
    }

    try {
      setTxError(null);
      setTxLoading(true);
      setTxInfo(null);

      const tx = await provider.getTransaction(hash);

      // 3️⃣ 链上没有查到
      if (!tx) {
        setTxError(
          "链上没有查到这笔交易：\n" +
            "• 请确认是 Sepolia 网络\n" +
            "• 确认交易已经被打包（非 pending）"
        );
        return;
      }

      if (!tx.blockNumber) {
        setTxError("提示：该交易正在打包（pending），请稍等后再查询。");
        return;
      }

      // 交易金额（wei -> ETH）
      const valueEth = formatEther(tx.value);

      // 如果还没打包进区块，blockNumber 可能是 null
      const currentBlock = await provider.getBlockNumber();
      const confirmations =
        tx.blockNumber != null ? currentBlock - tx.blockNumber + 1 : 0;

      setTxInfo({
        from: tx.from,
        to: tx.to,
        valueEth,
        blockNumber: tx.blockNumber,
        confirmations,
      });
    } catch (err: any) {
      if (err.code === -32602) {
        setTxError("RPC 参数错误，请检查输入格式。");
      } else if (
        err.message?.includes("limit") ||
        err.message?.includes("quota")
      ) {
        setTxError("Infura 调用次数额度已用完，请稍后重试或更换 API Key。");
      } else {
        setTxError("未知错误，请检查网络或 RPC 配置。");
      }
    } finally {
      setTxLoading(false);
    }
  };

  const [counterValue, setCounterValue] = useState<string>("");
  const [newCounterValue, setNewCounterValue] = useState<string>("");
  const [counterTxHash, setCounterTxHash] = useState<string>("");
  const [counterError, setCounterError] = useState<string>("");
  const [counterLoading, setCounterLoading] = useState(false);

  const readCounter = async () => {
    try {
      setCounterError("");
      setCounterLoading(true);

      const contract = new ethers.Contract(
        COUNTER_ADDRESS,
        COUNTER_ABI,
        provider
      );

      const v: string = await contract.value();
      setCounterValue(v);
    } catch (err: any) {
      console.error(err);
      setCounterError("读取失败：请检查 RPC 配置 & 合约地址是否正确。");
    } finally {
      setCounterLoading(false);
    }
  };

  const updateCounter = async () => {
    try {
      setCounterError("");
      setCounterTxHash("");
      setCounterLoading(true);

      if (!window.ethereum) {
        setCounterError("未检测到 MetaMask，请先安装扩展。");
        return;
      }

      // 让用户连接钱包
      const browserProvider = new ethers.BrowserProvider(window.ethereum);
      await browserProvider.send("eth_requestAccounts", []);

      // 确保在 Sepolia
      const network = await browserProvider.getNetwork();
      if (network.chainId !== 11155111n) {
        setCounterError("请先在 MetaMask 中切换到 Sepolia 网络再重试。");
        return;
      }

      const signer = await browserProvider.getSigner();

      const contract = new ethers.Contract(
        COUNTER_ADDRESS,
        COUNTER_ABI,
        signer
      );

      const v = newCounterValue;

      const tx = await contract.set(v);
      setCounterTxHash(tx.hash);

      // 等待打包
      await tx.wait();

      // 更新显示值
      const now: string = await contract.value();
      setCounterValue(now);
    } catch (err: any) {
      console.error(err);
      setCounterError(
        err?.info?.error?.message ??
          err?.message ??
          "写入失败：请检查 gas、余额和参数。"
      );
    } finally {
      setCounterLoading(false);
    }
  };

  const cardStyle = {
    padding: "24px",
    borderRadius: "24px",
    background: "rgba(248,250,252,0.08)",
    border: "1px solid rgba(226,232,240,0.15)",
    boxShadow: "0 18px 35px rgba(15,23,42,0.25)",
    backdropFilter: "blur(18px)",
    minHeight: "280px",
    display: "flex",
    flexDirection: "column",
    gap: "16px",
  } as const;

  return (
    <div
      style={{
        minHeight: "100vh",
        background:
          "radial-gradient(130% 140% at 15% 5%, rgba(147,197,253,0.45), transparent 55%)," +
          "radial-gradient(80% 120% at 85% 0%, rgba(148,233,210,0.35), transparent 45%)",
        backgroundColor: "#132442",
        color: "#e5e7eb",
        fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, sans-serif",
        display: "flex",
        justifyContent: "center",
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: "1600px",
          padding: "40px 48px 36px",
          display: "flex",
          flexDirection: "column",
          gap: "24px",
        }}
      >
        <div>
          <h1
            style={{ fontSize: "32px", fontWeight: 700, marginBottom: "6px" }}
          >
            Sepolia 链上数据读取 Demo（ethers.js）
          </h1>
          <p style={{ color: "#b3bedc", margin: 0 }}>
            使用 Infura + ethers.js 读取地址余额 & 交易详情 & 合约调用
          </p>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
            gap: "20px",
          }}
        >
          <div style={{ ...cardStyle }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: "14px",
              }}
            >
              <h2 style={{ fontSize: "18px", margin: 0 }}>地址余额查询</h2>
              {blockNumber !== null && (
                <span style={{ fontSize: "12px", color: "#fef08a" }}>
                  最新区块：{blockNumber}
                </span>
              )}
            </div>

            <input
              value={address}
              onChange={(e) => setAddress(e.target.value.trim())}
              placeholder="输入地址或直接使用 MetaMask 当前账户"
              style={{
                width: "100%",
                padding: "12px 14px",
                borderRadius: "12px",
                border: "1px solid rgba(148,163,184,0.2)",
                background: "rgba(13,21,36,0.65)",
                color: "#f8fafc",
                placeholderColor: "rgba(226,232,240,0.5)",
                marginBottom: "14px",
                fontSize: "14px",
                boxSizing: "border-box",
              }}
            />

            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: "10px",
                marginBottom: "16px",
              }}
            >
              <button
                onClick={handleUseMetamaskAddress}
                style={{
                  flex: 1,
                  minWidth: "150px",
                  padding: "10px 14px",
                  borderRadius: "999px",
                  border: "none",
                  background: "linear-gradient(90deg,#2563eb,#3b82f6)",
                  color: "#e5e7eb",
                  cursor: "pointer",
                  fontSize: "14px",
                  fontWeight: 600,
                }}
              >
                连接MetaMask
              </button>

              <button
                onClick={handleReadBalance}
                disabled={loadingBalance}
                style={{
                  flex: 1,
                  minWidth: "130px",
                  padding: "10px 14px",
                  borderRadius: "999px",
                  border: "none",
                  background: loadingBalance
                    ? "rgba(148,163,184,0.35)"
                    : "linear-gradient(90deg,#22c55e,#16a34a)",
                  color: "#020617",
                  cursor: loadingBalance ? "not-allowed" : "pointer",
                  fontSize: "14px",
                  fontWeight: 700,
                }}
              >
                {loadingBalance ? "读取中..." : "读取余额"}
              </button>
            </div>

            {error && (
              <div
                style={{
                  marginBottom: "10px",
                  padding: "10px 12px",
                  borderRadius: "12px",
                  background: "rgba(248,113,113,0.15)",
                  color: "#fecaca",
                  fontSize: "13px",
                }}
              >
                错误：{error}
              </div>
            )}

            {balance !== null && (
              <div
                style={{
                  padding: "10px 12px",
                  borderRadius: "12px",
                  background: "rgba(16,185,129,0.15)",
                  color: "#86efac",
                  fontSize: "14px",
                }}
              >
                余额：{balance} ETH
              </div>
            )}
          </div>

          <div style={{ ...cardStyle }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: "14px",
              }}
            >
              <h2 style={{ fontSize: "18px", margin: 0 }}>
                交易详情查询（按 tx hash）
              </h2>
              {txInfo && (
                <span style={{ fontSize: "12px", color: "#eab308" }}>
                  {txInfo.confirmations} 次确认
                </span>
              )}
            </div>

            <input
              value={txHash}
              onChange={(e) => setTxHash(e.target.value.trim())}
              placeholder="粘贴 Sepolia 交易哈希，例如 sepolia.etherscan.io"
              style={{
                width: "100%",
                padding: "12px 14px",
                borderRadius: "12px",
                border: "1px solid rgba(148,163,184,0.2)",
                background: "rgba(13,21,36,0.65)",
                color: "#f8fafc",
                marginBottom: "14px",
                fontSize: "14px",
                boxSizing: "border-box",
              }}
            />

            <button
              onClick={handleReadTransaction}
              disabled={txLoading}
              style={{
                width: "100%",
                padding: "12px 16px",
                borderRadius: "14px",
                border: "none",
                background: txLoading
                  ? "rgba(249,115,22,0.35)"
                  : "linear-gradient(90deg,#f97316,#fb923c)",
                color: "#111827",
                cursor: txLoading ? "not-allowed" : "pointer",
                fontSize: "15px",
                fontWeight: 700,
                marginBottom: "14px",
              }}
            >
              {txLoading ? "读取中..." : "读取交易详情"}
            </button>

            {txError && (
              <div
                style={{
                  marginBottom: "12px",
                  padding: "10px 12px",
                  borderRadius: "12px",
                  background: "rgba(248,113,113,0.15)",
                  color: "#fecaca",
                  fontSize: "13px",
                }}
              >
                错误：{txError}
              </div>
            )}

            {txInfo && (
              <div
                style={{
                  padding: "12px 14px",
                  borderRadius: "12px",
                  background: "rgba(2,6,23,0.6)",
                  border: "1px solid rgba(148,163,184,0.15)",
                  fontSize: "14px",
                  display: "grid",
                  gap: "6px",
                }}
              >
                <div>
                  <strong>From：</strong> {txInfo.from}
                </div>
                <div>
                  <strong>To：</strong> {txInfo.to ?? "（合约创建或尚未确定）"}
                </div>
                <div>
                  <strong>Value：</strong> {txInfo.valueEth} ETH
                </div>
                <div>
                  <strong>Block：</strong>
                  {txInfo.blockNumber ?? "未确认（pending）"}
                </div>
                <div>
                  <strong>Confirmations：</strong> {txInfo.confirmations}
                </div>
              </div>
            )}
          </div>

          <div style={{ ...cardStyle }}>
            <h2 style={{ fontSize: "18px", margin: 0 }}>
              Counter 合约 Demo（Sepolia）
            </h2>

            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                gap: "12px",
              }}
            >
              {counterValue !== "" && (
                <span style={{ color: "#cbd5f5" }}>当前值：{counterValue}</span>
              )}
            </div>

            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: "12px",
              }}
            >
              <input
                placeholder="要设置的新数值，如 123"
                value={newCounterValue}
                onChange={(e) => setNewCounterValue(e.target.value)}
                style={{
                  flex: "1 1 240px",
                  padding: "12px 14px",
                  borderRadius: "12px",
                  border: "1px solid rgba(148,163,184,0.2)",
                  background: "rgba(13,21,36,0.65)",
                  color: "#f8fafc",
                  boxSizing: "border-box",
                  marginBottom: '14px'
                }}
              />
            </div>

            <div
              style={{
                display: "flex",
                gap: "10px",
                flexWrap: "wrap",
                alignItems: "center",
              }}
            >
              <button
                onClick={readCounter}
                disabled={counterLoading}
                style={{
                  padding: "12px 18px",
                  flex: 1,
                  borderRadius: "12px",
                  border: "none",
                  background: counterLoading
                    ? "rgba(148,163,184,0.35)"
                    : "rgba(125,211,252,0.2)",
                  color: "#e0f2fe",
                  cursor: counterLoading ? "not-allowed" : "pointer",
                  fontWeight: 600,
                }}
              >
                读取当前值
              </button>

              <button
                onClick={updateCounter}
                disabled={counterLoading}
                style={{
                  padding: "12px 18px",
                  borderRadius: "12px",
                  flex: 1,
                  border: "none",
                  background: counterLoading
                    ? "rgba(249,115,22,0.25)"
                    : "linear-gradient(90deg,#f97316,#fb923c)",
                  color: "#111827",
                  fontWeight: 700,
                  cursor: counterLoading ? "not-allowed" : "pointer",
                }}
              >
                写入链上（set）
              </button>
            </div>

            {counterTxHash && (
              <p style={{ margin: 0, fontSize: "13px", color: "#4ade80" }}>
                已发送交易：{counterTxHash.slice(0, 10)}...（可在 Etherscan
                查看）
              </p>
            )}

            {counterError && (
              <p style={{ margin: 0, fontSize: "13px", color: "#fca5a5" }}>
                错误：{counterError}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default App;
