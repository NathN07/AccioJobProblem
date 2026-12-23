import CustomerChat from "@/components/chat/customer-chat";

type Props = {
  params: Promise<{ token: string }>;
};

export default async function CustomerChatPage({ params }: Props) {
  const { token } = await params;
  return <CustomerChat token={token} />;
}
