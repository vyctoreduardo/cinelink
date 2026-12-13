// Liga o Node.js (nodejs-mobile) dentro do app. O Node só pode ser iniciado uma vez por processo.
#include <jni.h>
#include <cstdlib>
#include <cstring>
#include <cstdio>
#include <vector>
#include "node.h"

extern "C" JNIEXPORT jint JNICALL
Java_com_vmslink_ponte_PonteService_startNode(JNIEnv *env, jclass, jobjectArray arguments, jstring logPath) {
    // saída do Node (console.log) vai para um arquivo que a tela do app mostra
    const char *lp = env->GetStringUTFChars(logPath, nullptr);
    freopen(lp, "w", stdout); freopen(lp, "a", stderr);
    setvbuf(stdout, nullptr, _IOLBF, 0); setvbuf(stderr, nullptr, _IONBF, 0);
    env->ReleaseStringUTFChars(logPath, lp);

    jsize argc = env->GetArrayLength(arguments);
    std::vector<std::string> args;
    size_t total = 0;
    for (jsize i = 0; i < argc; i++) {
        auto js = (jstring) env->GetObjectArrayElement(arguments, i);
        const char *s = env->GetStringUTFChars(js, nullptr);
        args.emplace_back(s); total += strlen(s) + 1;
        env->ReleaseStringUTFChars(js, s);
    }
    // o Node exige os argumentos num único bloco contínuo de memória
    char *buf = (char *) calloc(total, 1);
    std::vector<char *> argv(argc);
    char *cur = buf;
    for (jsize i = 0; i < argc; i++) { memcpy(cur, args[i].c_str(), args[i].size() + 1); argv[i] = cur; cur += args[i].size() + 1; }
    int r = node::Start(argc, argv.data());
    free(buf);
    return (jint) r;
}
