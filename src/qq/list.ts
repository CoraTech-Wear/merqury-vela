import { sendNapCatPostRequest } from "./request";

// 前端 pages/index 读取的会话项结构（camelCase）：
//   peerUin, peerName, chatType(1=好友, 2=群), msgTime, lastestMsg{ sender:{nickname}, message:[] }
interface RecentContactItem {
    peerUin: string;
    peerName: string;
    chatType: number;
    msgTime: number;
    lastestMsg: {
        sender: { nickname: string };
        message: any[];
    };
}

// 清洗显示名：去掉零宽不可见字符（QQ 昵称里偶发）后按普通空白 trim，空则回退
function cleanDisplayName(raw: any): string {
    if (typeof raw !== "string") return "";
    return raw.replace(/[\u200B-\u200D\u2060\uFEFF]/g, "").trim();
}

function buildEmptyItem(peerUin: string, peerName: string, chatType: number): RecentContactItem {
    return {
        peerUin,
        peerName,
        chatType,
        msgTime: 0,
        lastestMsg: {
            sender: { nickname: "" },
            message: []
        }
    };
}

/**
 * 获取最近会话列表。
 *
 * 部分实现（如 SnowLuma）把 /get_recent_contact 当作占位接口，恒返回空数组。
 * 此时退回用 /get_friend_list + /get_group_list 组合拼装会话列表，保证前端能正常显示。
 */
export async function getRecentContact(count: Number): Promise<any> {
    try {
        const res = await sendNapCatPostRequest("/get_recent_contact", {
            count: count
        });
        const list = res.data;

        // get_recent_contact 返回空数组 -> 用好友+群列表兜底
        if (Array.isArray(list) && list.length === 0) {
            const sessions = await buildSessionsFromContacts(Number(count));
            if (sessions.length > 0) {
                return {
                    status: "ok",
                    retcode: 0,
                    data: sessions,
                    message: "ok (fallback from get_friend_list + get_group_list)",
                    echo: res.echo ?? null,
                    wording: res.wording ?? ""
                };
            }
        }

        return res;
    }
    catch (err) {
        throw err;
    }
}

async function buildSessionsFromContacts(limit: number): Promise<RecentContactItem[]> {
    const sessions: RecentContactItem[] = [];

    // 好友 -> 私聊会话（chatType = 1）
    try {
        const friendRes = await sendNapCatPostRequest("/get_friend_list", {});
        const friends = friendRes.data;
        if (Array.isArray(friends)) {
            for (const f of friends) {
                const remark = typeof f.remark === "string" ? f.remark.trim() : "";
                const nickname = cleanDisplayName(f.nickname);
                sessions.push(buildEmptyItem(String(f.user_id), remark || nickname || `QQ ${f.user_id}`, 1));
            }
        }
    } catch (err) {
        global.logger.error(`get_friend_list fallback failed: ${JSON.stringify(err)}`);
    }

    // 群 -> 群聊会话（chatType = 2）
    try {
        const groupRes = await sendNapCatPostRequest("/get_group_list", {});
        const groups = groupRes.data;
        if (Array.isArray(groups)) {
            for (const g of groups) {
                const groupName = typeof g.group_name === "string" ? g.group_name.trim() : "";
                sessions.push(buildEmptyItem(String(g.group_id), groupName || `群 ${g.group_id}`, 2));
            }
        }
    } catch (err) {
        global.logger.error(`get_group_list fallback failed: ${JSON.stringify(err)}`);
    }

    if (limit > 0 && sessions.length > limit) {
        return sessions.slice(0, limit);
    }
    return sessions;
}
