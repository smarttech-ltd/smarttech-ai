// chat.cpp - SmartTech AI C++ Client - compile: g++ chat.cpp -lcurl -o chat
#include <iostream>
#include <curl/curl.h>
#include <string>
size_t WriteCb(void* c, size_t s, size_t n, std::string* out){ out->append((char*)c, s*n); return s*n; }
int main(){
  CURL* curl = curl_easy_init();
  std::string resp;
  std::string json = R"({"messages":[{"role":"user","content":"What is time?"}],"lang":"en","timezone":"Africa/Nairobi"})";
  curl_easy_setopt(curl, CURLOPT_URL, "https://smarttech-ai.pages.dev/api/chat");
  struct curl_slist* h = NULL; h = curl_slist_append(h, "Content-Type: application/json");
  curl_easy_setopt(curl, CURLOPT_HTTPHEADER, h);
  curl_easy_setopt(curl, CURLOPT_POSTFIELDS, json.c_str());
  curl_easy_setopt(curl, CURLOPT_WRITEFUNCTION, WriteCb);
  curl_easy_setopt(curl, CURLOPT_WRITEDATA, &resp);
  curl_easy_perform(curl);
  std::cout << resp << std::endl;
  return 0;
}
