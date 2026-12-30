import "server-only";

import type { EthBuying } from "@livepeer/console";

import { buyEthAction, checkBuyerCodeAction, quoteEthAction, sendBuyerCodeAction } from "./actions";
import { mockOnly } from "./clearinghouse";
import { ethSeller } from "./eth-seller";

/** How this instance's owner buys ETH in the console. Null where nobody sells it, and they are only told where to send it. */
export const ethBuying = (): EthBuying | null => (ethSeller() ? { quote: quoteEthAction, sendCode: sendBuyerCodeAction, checkCode: checkBuyerCodeAction, buy: buyEthAction, sample: mockOnly() } : null);
